import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as overview from "../src/core/finance/overview.ts";
import * as onboardingValidation from "../src/app/onboarding/onboarding-validation.ts";

function loadFinanceModule(relPath, deps = {}) {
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
    Array,
    JSON,
    require: (id) => {
      if (id === "@/core/finance/overview") return overview;
      if (id === "@/app/onboarding/onboarding-validation") {
        return onboardingValidation;
      }
      if (id in deps) return deps[id];
      throw new Error(`Unexpected dependency: ${id}`);
    },
  });
  return exports;
}

const notificationHelpers = loadFinanceModule(
  "notifications/notification-helpers.ts",
);
const transactionFormHelpers = loadFinanceModule(
  "transactions/transaction-form-helpers.ts",
);
const receiptStatusHelpers = loadFinanceModule(
  "receipts/receipt-status-helpers.ts",
);
const profileConflict = loadFinanceModule("profile/profile-conflict.ts");

const clone = (value) => JSON.parse(JSON.stringify(value));

test("notification reminder settings normalize safely and partition announcements from reminders", () => {
  const normalized = clone(
    notificationHelpers.normalizeReminderSettings({
      enabled: true,
      timeOfDay: "25:99",
      categories: { bill: false, budget: true, keepsake: "invalid" },
    }),
  );
  assert.deepEqual(normalized, {
    enabled: true,
    timeOfDay: "09:00",
    categories: {
      bill: false,
      subscription: true,
      budget: true,
      keepsake: true,
    },
  });

  const rows = [
    { id: "announcement:a1:1", title: "Cập nhật mới", date: "2026-11-10", href: "/help", kind: "system" },
    { id: "maintenance:m1", title: "Bảo trì", date: "2026-11-10", href: "/notifications", kind: "system" },
    { id: "bill:b1:2026-11-12", title: "Tiền điện", date: "2026-11-12", href: "/bills", kind: "bill" },
    { id: "budget:bg1:2026-11", title: "Ăn uống", date: "2026-11-10", href: "/budgets", kind: "budget" },
    { id: "warranty:k1:2026-12-01", title: "Tai nghe", date: "2026-12-01", href: "/keepsakes", kind: "warranty" },
  ];

  const partitioned = clone(
    notificationHelpers.partitionNotificationRows(rows, normalized),
  );
  assert.deepEqual(
    partitioned.announcements.map((r) => r.id),
    ["announcement:a1:1", "maintenance:m1"],
  );
  assert.deepEqual(
    partitioned.reminders.map((r) => r.id),
    ["budget:bg1:2026-11", "warranty:k1:2026-12-01"],
  );
  assert.equal(partitioned.hiddenCount, 1);

  const disabled = clone(
    notificationHelpers.partitionNotificationRows(rows, {
      ...normalized,
      enabled: false,
    }),
  );
  assert.equal(disabled.announcements.length, 2);
  assert.equal(disabled.reminders.length, 0);
  assert.equal(disabled.hiddenCount, 3);
});

test("transaction duplicate detection matches same amount, day, and similar Vietnamese note/title", () => {
  const candidates = [
    {
      id: "tx-1",
      title: "Cà phê Highlands",
      note: "Uống cùng team sáng thứ hai",
      amount: 85_000,
      kind: "expense",
      date: "2026-11-10",
      accountName: "Ví Tiền mặt",
    },
    {
      id: "tx-2",
      title: "Gửi xe",
      note: "Bãi xe tầng hầm",
      amount: 85_000,
      kind: "expense",
      date: "2026-11-10",
      accountName: "Ví Tiền mặt",
    },
  ];

  const matchedByNote = transactionFormHelpers.findPossibleDuplicate(
    {
      kind: "expense",
      amount: 85_000,
      date: "2026-11-10",
      title: "Cafe sáng",
      note: "uong cung team sang thu hai",
    },
    candidates,
  );
  assert.equal(matchedByNote?.id, "tx-1");

  const matchedByTitle = transactionFormHelpers.findPossibleDuplicate(
    {
      kind: "expense",
      amount: 85_000,
      date: "2026-11-10",
      title: "Ca phe Highlands",
      note: "",
    },
    candidates,
  );
  assert.equal(matchedByTitle?.id, "tx-1");

  const unrelatedSameAmount = transactionFormHelpers.findPossibleDuplicate(
    {
      kind: "expense",
      amount: 85_000,
      date: "2026-11-10",
      title: "Mua thuốc cảm",
      note: "Nhà thuốc Long Châu",
    },
    candidates,
  );
  assert.equal(unrelatedSameAmount, null);

  const differentDay = transactionFormHelpers.findPossibleDuplicate(
    {
      kind: "expense",
      amount: 85_000,
      date: "2026-11-11",
      title: "Cà phê Highlands",
      note: "Uống cùng team",
    },
    candidates,
  );
  assert.equal(differentDay, null);
});

test("transaction over-budget evaluator flags exceeded and near-limit monthly budgets", () => {
  const guards = transactionFormHelpers.buildMonthlyBudgetGuards({
    budgets: [
      {
        id: "b1",
        name: "Ăn uống",
        categoryId: "cat-food",
        defaultLimit: 1_000_000,
        currencyCode: "VND",
        alertPercent: 80,
        active: true,
        deletedAt: null,
      },
    ],
    periods: [{ budgetId: "b1", limit: 1_200_000 }],
    accounts: [{ id: "w1", currencyCode: "VND", openingBalance: 0 }],
    transactions: [
      {
        id: "t1",
        accountId: "w1",
        categoryId: "cat-food",
        kind: "expense",
        amount: 950_000,
        occurredAt: "2026-11-05T12:00:00Z",
        deletedAt: null,
      },
    ],
    splits: [],
    month: "2026-11",
  });

  const over = clone(
    transactionFormHelpers.evaluateOverBudget(
      {
        kind: "expense",
        amount: 350_000,
        categoryId: "cat-food",
        date: "2026-11-10",
        currencyCode: "VND",
      },
      guards,
    ),
  );
  assert.equal(over.level, "over");
  assert.equal(over.projected, 1_300_000);
  assert.equal(over.excess, 100_000);

  const warning = clone(
    transactionFormHelpers.evaluateOverBudget(
      {
        kind: "expense",
        amount: 100_000,
        categoryId: "cat-food",
        date: "2026-11-10",
        currencyCode: "VND",
      },
      guards,
    ),
  );
  assert.equal(warning.level, "warning");
  assert.equal(warning.remaining, 150_000);

  const incomeIgnored = transactionFormHelpers.evaluateOverBudget(
    {
      kind: "income",
      amount: 5_000_000,
      categoryId: "cat-food",
      date: "2026-11-10",
      currencyCode: "VND",
    },
    guards,
  );
  assert.equal(incomeIgnored, null);
});

test("receipt OCR status helpers cover all 4 states and image viewer transforms", () => {
  assert.equal(receiptStatusHelpers.receiptStatusMeta("processing").label, "Đang xử lý");
  assert.equal(receiptStatusHelpers.receiptStatusMeta("review_required").label, "Cần xem lại");
  assert.equal(receiptStatusHelpers.receiptStatusMeta("failed").label, "Lỗi ảnh");
  assert.equal(receiptStatusHelpers.receiptStatusMeta("confirmed").label, "Đã xác nhận");

  const summary = clone(
    receiptStatusHelpers.summarizeReceiptStatuses([
      { status: "processing", detectedTotal: null },
      { status: "review_required", detectedTotal: 85_000 },
      { status: "failed", detectedTotal: null },
      { status: "confirmed", detectedTotal: 120_000 },
    ]),
  );
  assert.deepEqual(summary, {
    total: 4,
    processing: 1,
    reviewRequired: 1,
    failed: 1,
    confirmed: 1,
    totalValue: 205_000,
  });

  assert.equal(receiptStatusHelpers.clampViewerZoom(0.2), 1);
  assert.equal(receiptStatusHelpers.clampViewerZoom(2.5), 2.5);
  assert.equal(receiptStatusHelpers.clampViewerZoom(9), 3);
  assert.equal(receiptStatusHelpers.nextRotationAngle(270), 0);
  assert.equal(
    receiptStatusHelpers.receiptFileName("user-1/receipts/2026-11-10.jpg"),
    "2026-11-10.jpg",
  );
});

test("profile validation reuses onboarding display name rules and conflict detection identifies external edits", () => {
  const invalidName = clone(
    profileConflict.validateProfileFields({
      displayName: "A",
      locale: "vi-VN",
      timezone: "Asia/Ho_Chi_Minh",
    }),
  );
  assert.equal(invalidName.ok, false);
  assert.match(invalidName.errors.displayName, /2 đến 40/);

  const digitsName = clone(
    profileConflict.validateProfileFields({
      displayName: "Bao 123",
      locale: "vi-VN",
      timezone: "Asia/Ho_Chi_Minh",
    }),
  );
  assert.equal(digitsName.ok, false);
  assert.ok(digitsName.errors.displayName);

  const valid = clone(
    profileConflict.validateProfileFields({
      displayName: "  Bảo   Nguyễn  ",
      locale: "vi-VN",
      timezone: "Asia/Ho_Chi_Minh",
    }),
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.value.displayName, "Bảo Nguyễn");

  const base = {
    displayName: "Bảo Nguyễn",
    locale: "vi-VN",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const serverChanged = {
    displayName: "Bảo Trần",
    locale: "en-US",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const draft = {
    displayName: "Bảo Lê",
    locale: "vi-VN",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const conflict = clone(
    profileConflict.detectProfileConflict(base, serverChanged, draft),
  );
  assert.equal(conflict.conflicted, true);
  assert.deepEqual(conflict.changedFields, ["displayName", "locale"]);

  const noConflict = clone(
    profileConflict.detectProfileConflict(base, base, draft),
  );
  assert.equal(noConflict.conflicted, false);

  const sameAsServer = clone(
    profileConflict.detectProfileConflict(base, serverChanged, serverChanged),
  );
  assert.equal(sameAsServer.conflicted, false);

  assert.equal(profileConflict.isConflictApiError({ status: 409 }), true);
  assert.equal(profileConflict.isConflictApiError({ status: 412 }), true);
  assert.equal(profileConflict.isConflictApiError({ status: 400 }), false);
});
