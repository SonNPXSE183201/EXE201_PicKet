import type { PicketApiClient } from "@picket/api-client";
import type { Transaction } from "@picket/domain";

import { loadAllTransactions } from "./load-transactions";
import { filterTransactions, type TransactionFilters } from "./transaction-filter";

export const transactionsPerPage = 30;

const day = /^\d{4}-\d{2}-\d{2}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = new Set(["expense", "income", "transfer", "refund"]);

export type TransactionPage = { rows: Transaction[]; total: number; page: number; pages: number };

/**
 * Filters the database can apply itself, or null. Text search stays in the
 * web (it ignores Vietnamese accents), so a search reads the full history.
 */
export function serverFilters(filters: TransactionFilters) {
  if (filters.q?.trim()) return null;
  if ((filters.from && !day.test(filters.from)) || (filters.to && !day.test(filters.to))) return null;
  if (filters.kind && !kinds.has(filters.kind)) return null;
  if ((filters.account && !uuid.test(filters.account)) || (filters.category && !uuid.test(filters.category))) return null;
  return {
    // Whole days in Vietnam time, like the in-memory filter.
    from: filters.from ? `${filters.from}T00:00:00+07:00` : undefined,
    to: filters.to ? `${filters.to}T23:59:59.999+07:00` : undefined,
    kind: (filters.kind || undefined) as "expense" | "income" | "transfer" | "refund" | undefined,
    wallet: filters.account || undefined,
    category: filters.category || undefined,
  };
}

/**
 * One page of the transaction list. Without a text search the database
 * filters, counts and pages (30 rows per request instead of the whole
 * history); an API that does not answer with a total yet falls back to
 * filtering the full history here.
 */
export async function loadTransactionPage(
  api: Pick<PicketApiClient, "listTransactions">,
  token: string,
  filters: TransactionFilters,
  requestedPage: number,
): Promise<TransactionPage> {
  const wanted = Math.max(1, Math.floor(requestedPage) || 1);
  const server = serverFilters(filters);
  if (server && server.from && server.to && server.from.slice(0, 10) > server.to.slice(0, 10)) {
    return { rows: [], total: 0, page: 1, pages: 1 };
  }
  if (server) {
    const read = (page: number) =>
      api.listTransactions(token, { ...server, limit: transactionsPerPage, offset: (page - 1) * transactionsPerPage, count: true });
    let result = await read(wanted);
    if (typeof result.total === "number") {
      const pages = Math.max(1, Math.ceil(result.total / transactionsPerPage));
      let page = wanted;
      // Past the last page (e.g. after deleting rows): show the last one.
      if (page > pages) {
        page = pages;
        result = await read(page);
      }
      return { rows: result.transactions, total: result.total ?? 0, page, pages };
    }
  }
  const filtered = filterTransactions(await loadAllTransactions(api, token), filters);
  const pages = Math.max(1, Math.ceil(filtered.length / transactionsPerPage));
  const page = Math.min(pages, wanted);
  return {
    rows: filtered.slice((page - 1) * transactionsPerPage, page * transactionsPerPage),
    total: filtered.length,
    page,
    pages,
  };
}
