import type { PicketApiClient } from "@picket/api-client";
import type { Transaction } from "@picket/domain";

export const transactionPageSize = 100;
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
export async function loadAllTransactions(api: PicketApiClient, token: string) {
  const rows: Transaction[] = [];
  const ids = new Set<string>();
  let offset = 0;
  let round = 1;
  while (offset < maxOffset) {
    const offsets: number[] = [];
    for (let i = 0; i < round && offset < maxOffset; i++) {
      offsets.push(offset);
      offset += transactionPageSize;
    }
    // Promise.all rejects on any failed page: an incomplete history is an error.
    const pages = await Promise.all(
      offsets.map((pageOffset) =>
        api.listTransactions(token, { limit: transactionPageSize, offset: pageOffset }),
      ),
    );
    for (const { transactions } of pages) {
      for (const row of transactions) {
        if (!ids.has(row.id)) {
          ids.add(row.id);
          rows.push(row);
        }
      }
      if (transactions.length < transactionPageSize) return rows;
    }
    // The first two rounds stay single so short histories do not over-fetch.
    if (offset > transactionPageSize) round = Math.min(round * 2, transactionPageConcurrency);
  }
  throw new Error("Dữ liệu quá lớn để tổng hợp. Hãy thu hẹp khoảng thời gian.");
}
