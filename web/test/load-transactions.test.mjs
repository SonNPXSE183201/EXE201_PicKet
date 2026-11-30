import test from "node:test";
import assert from "node:assert/strict";
import { loadAllTransactions } from "../src/core/finance/load-transactions.ts";

test("balance loader reads subsequent pages and deduplicates IDs", async () => {
  const calls = [];
  const first = Array.from({ length: 100 }, (_, i) => ({ id: String(i) }));
  const api = {
    listTransactions: async (token, query) => {
      calls.push({ token, ...query });
      return {
        transactions:
          query.offset === 0 ? first : [{ id: "99" }, { id: "100" }],
      };
    },
  };
  const rows = await loadAllTransactions(api, "qa-token");
  assert.equal(rows.length, 101);
  assert.equal(rows.at(-1).id, "100");
  assert.deepEqual(
    calls.map((c) => c.offset),
    [0, 100],
  );
  assert.ok(calls.every((c) => c.limit === 100 && c.token === "qa-token"));
});
test("balance loader propagates failures instead of returning an incomplete total", async () => {
  const api = {
    listTransactions: async (_token, query) => {
      if (query.offset) throw Error("offline");
      return {
        transactions: Array.from({ length: 100 }, (_, i) => ({
          id: String(i),
        })),
      };
    },
  };
  await assert.rejects(loadAllTransactions(api, "qa-token"), /offline/);
});

function pagedApi(total, { delayMs = 0 } = {}) {
  const calls = [];
  let inFlight = 0;
  let peak = 0;
  return {
    calls,
    peak: () => peak,
    api: {
      listTransactions: async (_token, { limit, offset }) => {
        calls.push(offset);
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        inFlight--;
        const count = Math.max(0, Math.min(limit, total - offset));
        return { transactions: Array.from({ length: count }, (_, i) => ({ id: String(offset + i) })) };
      },
    },
  };
}

test("short histories cost one request and never over-fetch", async () => {
  const short = pagedApi(37);
  assert.equal((await loadAllTransactions(short.api, "t")).length, 37);
  assert.deepEqual(short.calls, [0]);
  const two = pagedApi(150);
  assert.equal((await loadAllTransactions(two.api, "t")).length, 150);
  assert.deepEqual(two.calls, [0, 100]);
});

test("long histories read pages concurrently, bounded, in order", async () => {
  const long = pagedApi(2050, { delayMs: 2 });
  const rows = await loadAllTransactions(long.api, "t");
  assert.equal(rows.length, 2050);
  assert.deepEqual(rows.map((row) => Number(row.id)), Array.from({ length: 2050 }, (_, i) => i));
  assert.ok(long.peak() > 1 && long.peak() <= 4, `peak concurrency ${long.peak()}`);
  // 21 pages hold the history; at most three requests past the end are wasted.
  assert.ok(long.calls.length >= 21 && long.calls.length <= 24, `calls ${long.calls.length}`);
});

test("an exact multiple of the page size still stops at the empty page", async () => {
  const exact = pagedApi(200);
  assert.equal((await loadAllTransactions(exact.api, "t")).length, 200);
  assert.deepEqual(exact.calls.slice(0, 3), [0, 100, 200]);
});
