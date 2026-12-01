import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as reconciliationPolicy from "../src/core/finance/reconciliation-policy.ts";

const domain = {
  MAX_MONEY: 9_000_000_000_000,
  formatVnd(value) {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
      maximumFractionDigits: 0,
    }).format(value);
  },
};

function loadTs(relPath, dependencies = {}) {
  const source = readFileSync(new URL(`../src/app/(finance)/${relPath}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  runInNewContext(compiled, {
    exports,
    Intl,
    Date,
    Number,
    Math,
    Set,
    Map,
    Object,
    String,
    RegExp,
    require: (id) => {
      if (id === "@picket/domain") return domain;
      if (id === "@/core/finance/reconciliation-policy") return reconciliationPolicy;
      if (id in dependencies) return dependencies[id];
      throw new Error(`Unexpected dependency: ${id}`);
    },
  });
  return exports;
}

const walletHelpers = loadTs("accounts/wallet-helpers.ts");
const budgetHelpers = loadTs("budgets/budget-helpers.ts");
const planningHelpers = loadTs("planning/planning-helpers.ts");
const subscriptionHelpers = loadTs("subscriptions/subscription-helpers.ts");
const categoryHelpers = loadTs("categories/category-helpers.ts");
const reconcileHelpers = loadTs("reconcile/reconcile-helpers.ts");
const transactionHelpers = loadTs("transactions/transaction-helpers.ts");

test("transaction detail dates use Vietnam time and omit date-only anchor times", () => {
  assert.equal(
    transactionHelpers.transactionDateTimeLabel("2026-12-01T12:00:00.000Z"),
    "01/12/2026",
  );
  assert.equal(
    transactionHelpers.transactionDateTimeLabel("2026-12-01T00:00:00.000Z"),
    "01/12/2026",
  );
  assert.equal(
    transactionHelpers.transactionDateTimeLabel("2026-12-01T03:20:45.000Z"),
    "01/12/2026 · 10:20",
  );
});

test("wallet money formatting accepts only non-negative digits and formats thousand dots", () => {
  assert.equal(walletHelpers.extractMoneyDigits("-1.500.000 đ"), "1500000");
  assert.equal(walletHelpers.extractMoneyDigits("000"), "0");
  assert.equal(walletHelpers.extractMoneyDigits("00450"), "450");
  assert.equal(walletHelpers.extractMoneyDigits("abc"), "");
  assert.equal(walletHelpers.formatMoneyInputDisplay("1500000"), "1.500.000");
  assert.equal(walletHelpers.formatMoneyInputDisplay("0"), "0");
});

const clone = (value) => JSON.parse(JSON.stringify(value));

test("wallet totals keep currencies separate and skip archived or deleted wallets", () => {
  const accounts = [
    { id: "w1", currencyCode: "VND", archived: false, deletedAt: null },
    { id: "w2", currencyCode: "VND", archived: false, deletedAt: null },
    { id: "w3", currencyCode: "USD", archived: false, deletedAt: null },
    { id: "w4", currencyCode: "VND", archived: true, deletedAt: null },
    { id: "w5", currencyCode: "VND", archived: false, deletedAt: "2026-11-01T00:00:00Z" },
  ];
  const balances = { w1: 1_000_000, w2: 500_000, w3: 120, w4: 9_000_000, w5: 4_000_000 };
  const totals = clone(walletHelpers.summarizeWalletTotals(accounts, balances));
  assert.deepEqual(totals, [
    { currencyCode: "VND", total: 1_500_000, count: 2 },
    { currencyCode: "USD", total: 120, count: 1 },
  ]);
});

test("wallet form validation produces Vietnamese inline errors", () => {
  const errors = walletHelpers.validateAccountFormInput({
    name: "   ",
    currencyCode: "VN",
    openingBalanceDigits: "",
    requireOpeningBalance: true,
  });
  assert.ok(errors.name);
  assert.ok(errors.currencyCode);
  assert.ok(errors.openingBalance);
  assert.deepEqual(
    clone(
      walletHelpers.validateAccountFormInput({
        name: "Ví hằng ngày",
        currencyCode: "vnd",
        openingBalanceDigits: "0",
        requireOpeningBalance: true,
      }),
    ),
    {},
  );
});

test("budget status distinguishes ok, warning, over, and inactive pockets", () => {
  assert.deepEqual(clone(budgetHelpers.evaluateBudgetStatus(true, 500_000, 1_000_000, 80)), {
    percent: 50,
    status: "ok",
  });
  assert.deepEqual(clone(budgetHelpers.evaluateBudgetStatus(true, 850_000, 1_000_000, 80)), {
    percent: 85,
    status: "warning",
  });
  assert.deepEqual(clone(budgetHelpers.evaluateBudgetStatus(true, 1_200_000, 1_000_000, 80)), {
    percent: 120,
    status: "over",
  });
  assert.deepEqual(clone(budgetHelpers.evaluateBudgetStatus(false, 1_200_000, 1_000_000, 80)), {
    percent: 120,
    status: "inactive",
  });
});

test("planning transfer validation rejects identical source and destination pockets", () => {
  const samePocket = planningHelpers.validateTransferLimitInput({
    source: "b1",
    destination: "b1",
    amountDigits: "0",
  });
  assert.ok(samePocket.destination);
  assert.ok(samePocket.amount);
  assert.deepEqual(
    clone(
      planningHelpers.validateTransferLimitInput({
        source: "b1",
        destination: "b2",
        amountDigits: "250000",
      }),
    ),
    {},
  );
  assert.ok(
    planningHelpers.validateCloseMonthInput({ note: "", confirmation: "close" })
      .confirmation,
  );
});

test("subscriptions map cadences to Vietnamese and compute due summaries", () => {
  assert.equal(subscriptionHelpers.CADENCE_LABELS.monthly, "Hàng tháng");
  assert.equal(subscriptionHelpers.CADENCE_LABELS.weekly, "Hàng tuần");
  const today = "2026-11-10";
  const rows = [
    { id: "s1", amount: 500_000, nextDueAt: "2026-11-15T12:00:00Z", alertDays: 3, active: true, deletedAt: null },
    { id: "s2", amount: 200_000, nextDueAt: "2026-11-25T12:00:00Z", alertDays: 3, active: true, deletedAt: null },
    { id: "s3", amount: 100_000, nextDueAt: "2026-11-08T12:00:00Z", alertDays: 3, active: true, deletedAt: null },
    { id: "s4", amount: 999_000, nextDueAt: "2026-11-12T12:00:00Z", alertDays: 3, active: false, deletedAt: null },
  ];
  assert.equal(subscriptionHelpers.dueStatusInfo(rows[0], today).status, "warning");
  assert.equal(subscriptionHelpers.dueStatusInfo(rows[1], today).status, "success");
  assert.equal(subscriptionHelpers.dueStatusInfo(rows[2], today).status, "danger");
  assert.equal(subscriptionHelpers.dueStatusInfo(rows[3], today).status, "neutral");

  const summary = subscriptionHelpers.summarizeSubscriptions(rows, today);
  assert.equal(summary.activeCount, 3);
  assert.equal(summary.next30Amount, 700_000);
  assert.equal(summary.next7Amount, 600_000);
  assert.equal(summary.next7Count, 2);
});

test("category helpers map kinds to Vietnamese and normalize hex colors", () => {
  assert.equal(categoryHelpers.CATEGORY_KIND_LABELS.expense, "Khoản chi");
  assert.equal(categoryHelpers.CATEGORY_KIND_LABELS.income, "Khoản thu");
  assert.equal(categoryHelpers.CATEGORY_KIND_LABELS.both, "Cả hai");
  assert.equal(categoryHelpers.normalizeHexColor("#abc123"), "#ABC123");
  assert.equal(categoryHelpers.normalizeHexColor("invalid"), "#96606D");
});

test("reconcile validation enforces reason only when difference is non-zero", () => {
  const base = {
    accountId: "w1",
    statementDate: "2026-11-10",
    maxDate: "2026-11-10",
    statementBalanceDigits: "1000000",
    reason: "",
    confirmation: "RECONCILE",
  };
  assert.deepEqual(
    clone(reconcileHelpers.validateReconcileInput({ ...base, difference: 0 })),
    {},
  );
  assert.ok(
    reconcileHelpers.validateReconcileInput({ ...base, difference: 50_000 }).reason,
  );
  assert.ok(
    reconcileHelpers.validateReconcileInput({
      ...base,
      difference: 0,
      statementDate: "2026-11-12",
    }).statementDate,
  );
});
