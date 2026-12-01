import test from "node:test";
import assert from "node:assert/strict";
import { dailyCashflowSeries } from "../src/app/(finance)/dashboard/dashboard-data.ts";
import { vietnamDate } from "../src/core/finance/overview.ts";

const transaction = (extra) => ({
  id: crypto.randomUUID(),
  deletedAt: null,
  kind: "expense",
  amount: 100,
  accountId: "wallet",
  destinationAccountId: null,
  occurredAt: "2026-11-01T12:00:00Z",
  refundOfTransactionId: null,
  ...extra,
});

test("daily cashflow groups real income and expenses by Vietnam date", () => {
  const points = dailyCashflowSeries(
    [
      transaction({ amount: 100 }),
      transaction({ id: "income", kind: "income", amount: 250, occurredAt: "2026-11-01T18:00:00Z" }),
      transaction({ id: "transfer", kind: "transfer", amount: 900 }),
      transaction({ id: "deleted", amount: 500, deletedAt: "2026-11-02T00:00:00Z" }),
      transaction({ id: "other-month", occurredAt: "2026-10-31T16:00:00Z" }),
    ],
    "2026-11",
    "2026-11",
    "2026-11-02",
    vietnamDate,
  );

  assert.equal(points.length, 2);
  assert.deepEqual(points.map(({ label, amount }) => ({ label, amount })), [
    { label: "01/11", amount: 100 },
    { label: "02/11", amount: 250 },
  ]);
});

test("past months include their full calendar and future months have no bars", () => {
  const past = dailyCashflowSeries([], "2026-11", "2026-12", "2026-12-01", vietnamDate);
  const future = dailyCashflowSeries([], "2027-01", "2026-12", "2026-12-01", vietnamDate);

  assert.equal(past.length, 30);
  assert.equal(past[29].date, "2026-11-30");
  assert.deepEqual(future, []);
});
