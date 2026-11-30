import type { PicketApiClient } from "@picket/api-client";
import type { Transaction } from "@picket/domain";

/** One page per request; the API and PostgREST both cap a page at 1000 rows. */
export const transactionPageSize = 1000;
/** Page size accepted by API builds before 2026-11-30 (deploys briefly mix versions). */
export const legacyTransactionPageSize = 100;
const legacyRetryMs = 5 * 60 * 1000;
let legacyUntil = 0;
/** Upper bound on concurrent page reads, so one screen never floods the API. */
export const transactionPageConcurrency = 4;
const maxOffset = 100000;

/**
 * Never silently calculate a balance from only the first API page.
 *
 * Pages are read in rounds that grow 1, 1, 2, 4 (capped at
 * {@link transactionPageConcurrency}): a short history still costs one or two
 * requests, a long one no longer waits for every page in sequence, and at most
 * `concurrency - 1` requests past the end are wasted.
 */
export async function loadAllTransactions(
  api: Pick<PicketApiClient, "listTransactions">,
  token: string,
  options: { pageSize?: number; range?: TransactionRange } = {},
) {
  const range = options.range ?? {};
  let pageSize = options.pageSize ?? (Date.now() < legacyUntil ? legacyTransactionPageSize : transactionPageSize);
  let first: readonly Transaction[] | undefined;
  if (pageSize > legacyTransactionPageSize) {
    try {
      first = (await api.listTransactions(token, { ...range, limit: pageSize, offset: 0 })).transactions;
      if (first.length < pageSize) return dedupe(first);
    } catch (error) {
      // An older API rejects limits above 100 with 400: fall back for a while.
      if ((error as { status?: unknown })?.status !== 400) throw error;
      legacyUntil = Date.now() + legacyRetryMs;
      pageSize = legacyTransactionPageSize;
    }
  }
  return loadPages(api, token, pageSize, range, first);
}

/** Inclusive bounds on occurredAt, as ISO-8601 instants with a zone. */
export type TransactionRange = { from?: string; to?: string };

function dedupe(transactions: readonly Transaction[]) {
  const ids = new Set<string>();
  return transactions.filter((row) => !ids.has(row.id) && Boolean(ids.add(row.id)));
}

async function loadPages(
  api: Pick<PicketApiClient, "listTransactions">,
  token: string,
  pageSize: number,
  range: TransactionRange,
  first?: readonly Transaction[],
) {
  const rows: Transaction[] = first ? dedupe(first) : [];
  const ids = new Set<string>(rows.map((row) => row.id));
  let offset = first ? pageSize : 0;
  let round = 1;
  while (offset < maxOffset) {
    const offsets: number[] = [];
    for (let i = 0; i < round && offset < maxOffset; i++) {
      offsets.push(offset);
      offset += pageSize;
    }
    // Promise.all rejects on any failed page: an incomplete history is an error.
    const pages = await Promise.all(
      offsets.map((pageOffset) =>
        api.listTransactions(token, { ...range, limit: pageSize, offset: pageOffset }),
      ),
    );
    for (const { transactions } of pages) {
      for (const row of transactions) {
        if (!ids.has(row.id)) {
          ids.add(row.id);
          rows.push(row);
        }
      }
      if (transactions.length < pageSize) return rows;
    }
    // The first two rounds stay single so short histories do not over-fetch.
    if (offset > pageSize) round = Math.min(round * 2, transactionPageConcurrency);
  }
  throw new Error("Dữ liệu quá lớn để tổng hợp. Hãy thu hẹp khoảng thời gian.");
}
