import type { PicketApiClient } from "@picket/api-client";
import type { FinancialAccount, Transaction } from "@picket/domain";

import { loadAllTransactions, type TransactionRange } from "./load-transactions";
import { walletBalances } from "./overview";

type Api = Pick<PicketApiClient, "listTransactions" | "accountBalances">;
const idsPerRequest = 100;

/** First instant of a `YYYY-MM` month in Vietnam time. */
export function monthStart(month: string) {
  return `${month}-01T00:00:00+07:00`;
}

/** Last millisecond of a `YYYY-MM` month in Vietnam time. */
export function monthEnd(month: string) {
  const [year, value] = month.split("-").map(Number);
  const next = value === 12 ? `${year + 1}-01` : `${year}-${String(value + 1).padStart(2, "0")}`;
  return new Date(Date.parse(monthStart(next)) - 1).toISOString();
}

/** `YYYY-MM` shifted by whole months. */
export function shiftMonth(month: string, delta: number) {
  const d = new Date(`${month}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

const inRange = (row: Transaction, range: TransactionRange) => {
  const at = Date.parse(row.occurredAt);
  return (!range.from || at >= Date.parse(range.from)) && (!range.to || at <= Date.parse(range.to));
};

/**
 * Only the records in `range`, plus (when asked) the originals that refunds in
 * the range point at, so category totals can still prorate them. The API
 * filters by date; an older API ignores the filter, so rows are checked here
 * too and the result never depends on which build answered.
 */
export async function loadTransactionsInRange(
  api: Api,
  token: string,
  range: TransactionRange,
  options: { refundOriginals?: boolean } = {},
): Promise<Transaction[]> {
  const loaded = await loadAllTransactions(api, token, { range });
  const rows = loaded.filter((row) => inRange(row, range));
  if (!options.refundOriginals) return rows;
  const have = new Set(rows.map((row) => row.id));
  // An older API returned the whole history: the originals are already here.
  const byId = new Map(loaded.map((row) => [row.id, row]));
  const missing: string[] = [];
  for (const row of rows) {
    const id = row.refundOfTransactionId;
    if (!id || have.has(id)) continue;
    const original = byId.get(id);
    if (original) rows.push(original);
    else missing.push(id);
    have.add(id);
  }
  for (const id of missing) have.delete(id);
  for (let i = 0; i < missing.length; i += idsPerRequest) {
    const wanted = new Set(missing.slice(i, i + idsPerRequest));
    const { transactions } = await api.listTransactions(token, { ids: [...wanted], limit: wanted.size });
    for (const row of transactions) if (wanted.has(row.id) && !have.has(row.id)) {
      have.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

/**
 * Current balance of every wallet, summed by the database. Until the API and
 * database are updated (endpoint missing or failing), it falls back to adding
 * up the full history like before, so balances are never wrong or missing.
 */
export async function loadWalletBalances(
  api: Api,
  token: string,
  accounts: Pick<FinancialAccount, "id" | "openingBalance">[],
  /** Started earlier with {@link requestWalletBalances}, in parallel with other reads. */
  started?: Promise<Record<string, number> | null>,
): Promise<Record<string, number>> {
  const balances = await (started ?? requestWalletBalances(api, token));
  if (balances && accounts.every((account) => Number.isSafeInteger(balances[account.id]))) {
    return Object.fromEntries(accounts.map((account) => [account.id, balances[account.id]]));
  }
  return walletBalances(accounts, await loadAllTransactions(api, token));
}

/** The database balances, or null when the endpoint is missing or failing. Never rejects. */
export function requestWalletBalances(api: Api, token: string): Promise<Record<string, number> | null> {
  return api.accountBalances(token).then((page) => page.balances).catch(() => null);
}

/**
 * Accounts whose opening balance is shifted so that adding up only `rows`
 * gives each wallet's real current balance. Lets the forecast (which sums
 * openingBalance + records) run on a recent window instead of all history.
 */
export function rebaseAccounts<A extends Pick<FinancialAccount, "id" | "openingBalance">>(
  accounts: A[],
  balances: Record<string, number>,
  rows: Transaction[],
): A[] {
  const windowOnly = walletBalances(accounts.map((account) => ({ ...account, openingBalance: 0 })), rows);
  return accounts.map((account) => ({
    ...account,
    openingBalance: (balances[account.id] ?? account.openingBalance) - (windowOnly[account.id] ?? 0),
  }));
}

/**
 * One live transaction by id, or null. An older API ignores the `ids`
 * filter; when it answers with some other record, the full history is read.
 */
export async function loadTransactionById(api: Api, token: string, id: string): Promise<Transaction | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const { transactions } = await api.listTransactions(token, { ids: [id], limit: 1 });
  if (!transactions.length) return null;
  const hit = transactions.find((row) => row.id === id);
  if (hit) return hit.deletedAt ? null : hit;
  return (await loadAllTransactions(api, token)).find((row) => row.id === id && !row.deletedAt) ?? null;
}
