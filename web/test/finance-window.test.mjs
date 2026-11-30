import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { loadAllTransactions } from "../src/core/finance/load-transactions.ts";
import { filterTransactions } from "../src/core/finance/transaction-filter.ts";

// The overview helpers are plain functions; load them the same way as the module under test.
function load(file, dependencies) {
  const source = readFileSync(new URL(`../src/core/finance/${file}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(compiled, { exports, URL, Date, Number, Math, Set, Map, Object, Promise, require: (id) => {
    assert.ok(id in dependencies, `Unexpected dependency: ${id}`);
    return dependencies[id];
  } });
  return exports;
}
const overview = load("overview.ts", {});
const window = load("load-window.ts", { "./load-transactions": { loadAllTransactions }, "./overview": overview });
const pageModule = load("transaction-page.ts", { "./load-transactions": { loadAllTransactions }, "./transaction-filter": { filterTransactions } });

const W1 = "11111111-1111-1111-1111-111111111111", W2 = "22222222-2222-2222-2222-222222222222";
const tx = (id, occurredAt, kind, amount, extra = {}) => ({
  id, occurredAt, kind, amount, accountId: W1, destinationAccountId: null, categoryId: null,
  refundOfTransactionId: null, title: id, note: "", deletedAt: null, ...extra,
});
const history = [
  tx("t5", "2026-11-20T03:00:00Z", "refund", 20, { refundOfTransactionId: "t1" }),
  tx("t4", "2026-11-10T03:00:00Z", "transfer", 100, { destinationAccountId: W2 }),
  tx("t3", "2026-11-01T03:00:00Z", "income", 1000),
  tx("t2", "2026-10-15T03:00:00Z", "expense", 50),
  tx("t1", "2026-09-01T03:00:00Z", "expense", 80),
];
const accounts = [{ id: W1, openingBalance: 500 }, { id: W2, openingBalance: 0 }];

/** An API that honours (or, as an old build, ignores) the new filters. */
function api({ filters = true, balances = true } = {}) {
  const calls = [];
  return {
    calls,
    async listTransactions(_token, options) {
      calls.push(options);
      let rows = history;
      if (filters) {
        if (options.ids) rows = rows.filter((row) => options.ids.includes(row.id));
        if (options.from) rows = rows.filter((row) => Date.parse(row.occurredAt) >= Date.parse(options.from));
        if (options.to) rows = rows.filter((row) => Date.parse(row.occurredAt) <= Date.parse(options.to));
        if (options.kind) rows = rows.filter((row) => row.kind === options.kind);
        if (options.wallet) rows = rows.filter((row) => row.accountId === options.wallet);
      }
      const page = rows.slice(options.offset ?? 0, (options.offset ?? 0) + (options.limit ?? 100));
      return filters && options.count ? { transactions: page, total: rows.length } : { transactions: page };
    },
    async accountBalances() {
      if (!balances) throw Object.assign(new Error("not found"), { status: 404 });
      return { balances: overview.walletBalances(accounts, history) };
    },
  };
}

test("month bounds are whole Vietnam-time months", () => {
  assert.equal(window.monthStart("2026-11"), "2026-11-01T00:00:00+07:00");
  assert.equal(window.monthEnd("2026-11"), "2026-11-30T16:59:59.999Z");
  assert.equal(window.monthEnd("2026-12"), "2026-12-31T16:59:59.999Z");
  assert.equal(window.shiftMonth("2026-01", -7), "2025-06");
});

test("a month window reads only that month plus the refunded originals", async () => {
  for (const filters of [true, false]) {
    const client = api({ filters });
    const rows = await window.loadTransactionsInRange(client, "t",
      { from: window.monthStart("2026-11"), to: window.monthEnd("2026-11") }, { refundOriginals: true });
    assert.deepEqual(rows.map((row) => row.id).sort(), ["t1", "t3", "t4", "t5"], `filters=${filters}`);
    assert.equal(client.calls[0].from, "2026-11-01T00:00:00+07:00");
  }
});

test("database balances are used, and the full history only when they are unavailable", async () => {
  const expected = overview.walletBalances(accounts, history);
  const fast = api();
  assert.deepEqual(await window.loadWalletBalances(fast, "t", accounts), expected);
  assert.equal(fast.calls.length, 0, "no history is read when the database answers");
  const legacy = api({ balances: false });
  assert.deepEqual(await window.loadWalletBalances(legacy, "t", accounts), expected);
  assert.ok(legacy.calls.length > 0);
});

test("rebased opening balances make a window add up to the real balance", () => {
  const balances = overview.walletBalances(accounts, history);
  const recent = history.slice(0, 3);
  const rebased = window.rebaseAccounts(accounts, balances, recent);
  assert.deepEqual(overview.walletBalances(rebased, recent), balances);
});

test("the transaction list is paged by the database when no text search is used", async () => {
  const client = api();
  const page = await pageModule.loadTransactionPage(client, "t", { kind: "expense", from: "2026-09-01", to: "2026-10-31" }, 1);
  assert.deepEqual(page.rows.map((row) => row.id), ["t2", "t1"]);
  assert.equal(page.total, 2);
  assert.equal(client.calls.length, 1);
  assert.deepEqual(
    { from: client.calls[0].from, to: client.calls[0].to, limit: client.calls[0].limit, count: client.calls[0].count },
    { from: "2026-09-01T00:00:00+07:00", to: "2026-10-31T23:59:59.999+07:00", limit: 30, count: true },
  );
});

test("text search, odd filters or an old API fall back to filtering the full history", async () => {
  assert.equal(pageModule.serverFilters({ q: "cafe" }), null);
  assert.equal(pageModule.serverFilters({ kind: "gift" }), null);
  assert.equal(pageModule.serverFilters({ from: "30/11/2026" }), null);
  const old = api({ filters: false });
  const page = await pageModule.loadTransactionPage(old, "t", { kind: "income" }, 1);
  assert.deepEqual(page.rows.map((row) => row.id), ["t3"]);
  const searched = await pageModule.loadTransactionPage(api(), "t", { q: "T4" }, 1);
  assert.deepEqual(searched.rows.map((row) => row.id), ["t4"]);
});

test("a page past the end shows the last page; from after to is empty", async () => {
  const page = await pageModule.loadTransactionPage(api(), "t", {}, 9);
  assert.equal(page.page, 1);
  assert.equal(page.rows.length, 5);
  const none = await pageModule.loadTransactionPage(api(), "t", { from: "2026-11-30", to: "2026-11-01" }, 1);
  assert.equal(none.total, 0);
});
