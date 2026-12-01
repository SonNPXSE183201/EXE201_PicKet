import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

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

function loadFinanceTs(relPath) {
  const source = readFileSync(
    new URL(`../src/app/(finance)/${relPath}`, import.meta.url),
    "utf8",
  );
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
    URLSearchParams,
    encodeURIComponent,
    require: (id) => {
      if (id === "@picket/domain") return domain;
      throw new Error(`Unexpected dependency: ${id}`);
    },
  });
  return exports;
}

const readFinance = (relPath) =>
  readFileSync(new URL(`../src/app/(finance)/${relPath}`, import.meta.url), "utf8");

const walletHelpers = loadFinanceTs("accounts/wallet-helpers.ts");
const categoryHelpers = loadFinanceTs("categories/category-helpers.ts");
const subscriptionHelpers = loadFinanceTs("subscriptions/subscription-helpers.ts");
const billHelpers = loadFinanceTs("bills/bill-helpers.ts");
const captureHelpers = loadFinanceTs("capture/capture-helpers.ts");

const clone = (value) => JSON.parse(JSON.stringify(value));

test("wallet detail helpers build wallet transaction href and reconcile diff", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const href = walletHelpers.accountTransactionsHref(id);
  assert.ok(href.startsWith(`/transactions?wallet=${id}`));
  assert.ok(href.includes(`account=${id}`));

  assert.equal(walletHelpers.walletReconcileDiff(2_450_000, "2500000"), 50_000);
  assert.equal(walletHelpers.walletReconcileDiff(2_450_000, "2400000"), -50_000);
  assert.equal(walletHelpers.walletReconcileDiff(2_450_000, "2450000"), 0);
  assert.equal(walletHelpers.walletReconcileDiff(2_450_000, ""), null);
  assert.equal(walletHelpers.walletReconcileDiff(2_450_000, "abc"), null);
});

test("category helpers resolve explicit paper art icon and normalize aliases", () => {
  assert.equal(
    categoryHelpers.getCategoryPaperArt("Chi tiêu chung", "pet"),
    "/paper/category-pet-v1.png",
  );
  assert.equal(
    categoryHelpers.getCategoryPaperArt("Cà phê sáng"),
    "/paper/category-cafe-v1.png",
  );
  assert.equal(categoryHelpers.normalizeCategoryIconId("transport"), "vehicle");
  assert.equal(categoryHelpers.normalizeCategoryIconId("gaming"), "leisure");
  assert.equal(categoryHelpers.normalizeCategoryIconId("unknown-icon"), "shopping");
});

test("subscription upcomingDueDates projects weekly, monthly, quarterly, yearly and custom schedules", () => {
  assert.deepEqual(
    clone(subscriptionHelpers.upcomingDueDates("2026-11-10T12:00:00.000Z", "weekly", 1, 3)),
    ["2026-11-10", "2026-11-17", "2026-11-24"],
  );
  assert.deepEqual(
    clone(subscriptionHelpers.upcomingDueDates("2026-11-15T12:00:00.000Z", "monthly", 1, 3)),
    ["2026-11-15", "2026-12-15", "2027-01-15"],
  );
  assert.deepEqual(
    clone(subscriptionHelpers.upcomingDueDates("2026-01-10T12:00:00.000Z", "quarterly", 3, 3)),
    ["2026-01-10", "2026-04-10", "2026-07-10"],
  );
  assert.deepEqual(
    clone(subscriptionHelpers.upcomingDueDates("2026-01-10T12:00:00.000Z", "custom", 2, 3)),
    ["2026-01-10", "2026-03-10", "2026-05-10"],
  );
  assert.deepEqual(
    clone(subscriptionHelpers.upcomingDueDates("2026-05-01T12:00:00.000Z", "yearly", 12, 2)),
    ["2026-05-01", "2027-05-01"],
  );
});

test("bill helpers format countdowns, status tones and inline errors", () => {
  assert.equal(billHelpers.billStatusTone("paid"), "success");
  assert.equal(billHelpers.billStatusTone("overdue"), "danger");
  assert.equal(billHelpers.billStatusTone("pending"), "warning");
  assert.equal(billHelpers.billStatusTone("cancelled"), "neutral");

  assert.equal(
    billHelpers.billDueCountdown({ dueAt: "2026-11-10T12:00:00Z", status: "pending" }, "2026-11-10"),
    "Đến hạn hôm nay",
  );
  assert.equal(
    billHelpers.billDueCountdown({ dueAt: "2026-11-14T12:00:00Z", status: "pending" }, "2026-11-10"),
    "Còn 4 ngày đến hạn",
  );
  assert.equal(
    billHelpers.billDueCountdown({ dueAt: "2026-11-08T12:00:00Z", status: "overdue" }, "2026-11-10"),
    "Quá hạn 2 ngày",
  );
  assert.equal(
    billHelpers.billDueCountdown({ dueAt: "2026-11-08T12:00:00Z", status: "paid" }, "2026-11-10"),
    "Đã hoàn tất thanh toán",
  );

  const invalid = billHelpers.validateBillFormInput({
    title: "   ",
    amountDigits: "0",
    dueAt: "",
  });
  assert.ok(invalid.title);
  assert.ok(invalid.amount);
  assert.ok(invalid.dueAt);
  assert.deepEqual(
    clone(
      billHelpers.validateBillFormInput({
        title: "Tiền điện tháng 12",
        amountDigits: "450000",
        dueAt: "2026-12-10",
      }),
    ),
    {},
  );
});

test("capture saved helpers validate receipt UUIDs and build redirect hrefs", () => {
  const validId = "22222222-2222-4222-8222-222222222222";
  assert.equal(captureHelpers.isValidReceiptId(validId), true);
  assert.equal(captureHelpers.isValidReceiptId("not-a-uuid"), false);
  assert.equal(captureHelpers.isValidReceiptId(undefined), false);

  assert.equal(
    captureHelpers.captureSavedHref(validId, false),
    `/capture/saved?receipt=${validId}`,
  );
  assert.equal(
    captureHelpers.captureSavedHref(validId, true),
    `/capture/saved?receipt=${validId}&duplicate=exact_hash`,
  );
  assert.equal(
    captureHelpers.receiptDetailHref(validId, false),
    `/receipts/${validId}?saved=1`,
  );
  assert.equal(
    captureHelpers.formatReceiptPurchasedDate("2026-12-01T12:00:00.000Z"),
    "01/12/2026",
  );
});

test("new and detail routes exist and list pages wire links to them", () => {
  const expectedRoutes = [
    "accounts/new/page.tsx",
    "accounts/[id]/page.tsx",
    "categories/new/page.tsx",
    "categories/[id]/page.tsx",
    "subscriptions/new/page.tsx",
    "subscriptions/[id]/page.tsx",
    "bills/new/page.tsx",
    "bills/[id]/page.tsx",
    "capture/saved/page.tsx",
  ];
  for (const rel of expectedRoutes) {
    assert.ok(
      existsSync(new URL(`../src/app/(finance)/${rel}`, import.meta.url)),
      `Missing route ${rel}`,
    );
  }

  assert.match(readFinance("accounts/page.tsx"), /href="\/accounts\/new"/);
  assert.match(readFinance("accounts/accounts-client.tsx"), /\/accounts\/\$\{account\.id\}/);
  assert.match(readFinance("categories/page.tsx"), /href="\/categories\/new"/);
  assert.match(readFinance("categories/categories-client.tsx"), /\/categories\/\$\{category\.id\}/);
  assert.match(readFinance("subscriptions/page.tsx"), /href="\/subscriptions\/new"/);
  assert.match(readFinance("subscriptions/subscriptions-client.tsx"), /\/subscriptions\/\$\{row\.id\}/);
  assert.match(readFinance("bills/page.tsx"), /href="\/bills\/new"/);
  assert.match(readFinance("bills/page.tsx"), /\/bills\/\$\{bill\.id\}/);

  assert.match(readFinance("capture/capture-form.tsx"), /captureSavedHref/);
  const savedPage = readFinance("capture/saved/page.tsx");
  assert.match(savedPage, /Xem hoá đơn/);
  assert.match(savedPage, /Lưu thêm hoá đơn/);
  assert.match(savedPage, /Tạo giao dịch/);
});
