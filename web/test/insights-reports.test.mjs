import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  addCalendarDays,
  buildBudgetSnapshots,
  buildWeeklyStoryData,
  formatWeekRangeLabel,
  mondayOfWeek,
  resolveWeekStart,
} from "../src/app/(finance)/insights/weekly/weekly-data.ts";
import {
  reconstructBalanceHistory,
  resolveBalanceDays,
} from "../src/app/(finance)/insights/balance/balance-data.ts";
import { vietnamDate } from "../src/core/finance/overview.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const fmtVnd = (value) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);

const tx = (extra) => ({
  id: crypto.randomUUID(),
  version: 1,
  createdAt: "2026-11-05T00:00:00Z",
  updatedAt: "2026-11-05T00:00:00Z",
  deletedAt: null,
  title: "Giao dịch",
  amount: 100_000,
  kind: "expense",
  accountId: "w1",
  destinationAccountId: null,
  categoryId: "food",
  occurredAt: "2026-11-05T05:00:00Z",
  note: "",
  refundOfTransactionId: null,
  ...extra,
});

test("weekly date helpers snap to Vietnam Monday and cap future weeks", () => {
  // 2026-11-08 is a Sunday -> Monday is 2026-11-02
  assert.equal(mondayOfWeek("2026-11-08"), "2026-11-02");
  assert.equal(mondayOfWeek("2026-11-02"), "2026-11-02");
  assert.equal(addCalendarDays("2026-11-02", 6), "2026-11-08");
  assert.equal(resolveWeekStart("2026-11-05", "2026-11-08"), "2026-11-02");
  assert.equal(resolveWeekStart("2026-11-25", "2026-11-08"), "2026-11-02");
  assert.equal(resolveWeekStart("invalid", "2026-11-08"), "2026-11-02");
  assert.equal(
    formatWeekRangeLabel("2026-11-02", "2026-11-08", "2026-11-08"),
    "02 – 08 tháng 11",
  );
  assert.equal(
    formatWeekRangeLabel("2026-10-26", "2026-11-01", "2026-11-08"),
    "26/10 – 01/11",
  );
});

test("buildWeeklyStoryData computes totals, previous-week delta, budget remaining, and highlights", () => {
  // Current week: Mon 2026-11-02 .. Sun 2026-11-08 (VN time)
  // Previous week: Mon 2026-10-26 .. Sun 2026-11-01 (VN time)
  const foodTx = tx({
    id: "tx-food-cur",
    amount: 400_000,
    categoryId: "food",
    occurredAt: "2026-11-03T10:00:00+07:00",
  });
  const refundTx = tx({
    id: "tx-food-ref",
    kind: "refund",
    amount: 50_000,
    categoryId: null,
    refundOfTransactionId: "tx-food-cur",
    occurredAt: "2026-11-04T10:00:00+07:00",
  });
  const incomeTx = tx({
    id: "tx-inc",
    kind: "income",
    amount: 4_000_000,
    categoryId: "salary",
    occurredAt: "2026-11-02T09:00:00+07:00",
  });
  // UTC 2026-11-01T18:00:00Z is 2026-11-02 01:00+07:00 -> belongs to current week!
  const boundaryTx = tx({
    id: "tx-boundary",
    amount: 150_000,
    categoryId: "transport",
    occurredAt: "2026-11-01T18:00:00Z",
  });
  // Previous week spending: 1_000_000
  const prevFood = tx({
    id: "tx-food-prev",
    amount: 1_000_000,
    categoryId: "food",
    occurredAt: "2026-10-28T12:00:00+07:00",
  });

  const budgets = buildBudgetSnapshots({
    budgets: [
      {
        id: "b-food",
        categoryId: "food",
        name: "Ăn uống",
        currencyCode: "VND",
        defaultLimit: 2_000_000,
        alertPercent: 80,
        active: true,
        deletedAt: null,
        version: 1,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
      {
        id: "b-inactive",
        categoryId: "transport",
        name: "Di chuyển",
        currencyCode: "VND",
        defaultLimit: 1_000_000,
        alertPercent: 80,
        active: false,
        deletedAt: null,
        version: 1,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
    ],
    currency: "VND",
    categories: [
      { id: "food", name: "Ăn uống" },
      { id: "transport", name: "Di chuyển" },
    ],
    planningPeriods: [{ budgetId: "b-food", limit: 2_500_000 }],
    categorySpendById: new Map([["food", 500_000]]),
  });

  const result = buildWeeklyStoryData({
    weekStart: "2026-11-02",
    today: "2026-11-08",
    transactions: [foodTx, refundTx, incomeTx, boundaryTx, prevFood],
    splits: [],
    budgets,
    categories: [
      { id: "food", name: "Ăn uống" },
      { id: "transport", name: "Di chuyển" },
    ],
    receipts: [
      {
        id: "r1",
        merchant: "Nhà thuốc An Khang",
        purchasedAt: "2026-11-07T09:00:00+07:00",
        createdAt: "2026-11-07T09:00:00+07:00",
        reviewRequired: true,
        status: "review_required",
        deletedAt: null,
      },
    ],
    dateInVietnam: vietnamDate,
    formatMoney: fmtVnd,
  });

  assert.equal(result.current.income, 4_000_000);
  assert.equal(result.current.incomeCount, 1);
  // 400k - 50k refund + 150k boundary = 500k
  assert.equal(result.current.expense, 500_000);
  assert.equal(result.previous.expense, 1_000_000);
  assert.equal(result.expenseDelta, -500_000);
  assert.equal(result.expenseChangePercent, -50);
  assert.equal(result.activeBudgetCount, 1);
  assert.equal(result.remainingBudgetTotal, 2_000_000);
  assert.equal(result.canGoNext, false);
  assert.match(result.heroTitle, /kế hoạch hơn/);
  assert.ok(result.highlights.some((item) => item.id === "budget-kept:b-food"));
  assert.ok(result.highlights.some((item) => item.id === "receipts-review:1"));
  assert.ok(result.highlights.some((item) => item.id === "cat-change:food"));
});

test("reconstructBalanceHistory walks backwards from current balance in Vietnam days", () => {
  assert.equal(resolveBalanceDays("7"), 7);
  assert.equal(resolveBalanceDays("90"), 90);
  assert.equal(resolveBalanceDays("30"), 30);
  assert.equal(resolveBalanceDays("unknown"), 30);

  const active = new Set(["w1", "w2"]);
  // Current balance across w1+w2 = 1_500_000 (includes a future-dated tx of +100k on 2026-11-12)
  // On 2026-11-10 (today): expense 200k (-200k)
  // On 2026-11-08: internal transfer w1 -> w2 (net 0)
  // On 2026-11-04 (startDay of 7d window): income 500k (+500k)
  const history = reconstructBalanceHistory({
    today: "2026-11-10",
    days: 7,
    currentTotalBalance: 1_500_000,
    activeAccountIds: active,
    transactions: [
      tx({
        id: "future",
        kind: "income",
        amount: 100_000,
        occurredAt: "2026-11-12T10:00:00+07:00",
      }),
      tx({
        id: "today-exp",
        kind: "expense",
        amount: 200_000,
        occurredAt: "2026-11-10T15:00:00+07:00",
      }),
      tx({
        id: "internal-transfer",
        kind: "transfer",
        amount: 300_000,
        accountId: "w1",
        destinationAccountId: "w2",
        occurredAt: "2026-11-08T10:00:00+07:00",
      }),
      tx({
        id: "start-inc",
        kind: "income",
        amount: 500_000,
        occurredAt: "2026-11-04T08:00:00+07:00",
      }),
      tx({
        id: "deleted-tx",
        kind: "expense",
        amount: 999_000,
        deletedAt: "2026-11-09T00:00:00Z",
        occurredAt: "2026-11-09T08:00:00+07:00",
      }),
    ],
    dateInVietnam: vietnamDate,
  });

  assert.equal(history.points.length, 7);
  assert.equal(history.startDay, "2026-11-04");
  assert.equal(history.previousDay, "2026-11-03");
  // End of 11-10 excludes future +100k -> 1_400_000
  assert.equal(history.todayBalance, 1_400_000);
  // End of 11-09 before today's -200k -> 1_600_000
  assert.equal(history.points[5].balance, 1_600_000);
  // End of 11-04 -> 1_600_000 (transfer on 11-08 had net 0)
  assert.equal(history.points[0].balance, 1_600_000);
  // Previous period closing (11-03) before 11-04 +500k -> 1_100_000
  assert.equal(history.previousPeriodBalance, 1_100_000);
  assert.equal(history.periodChange, 300_000);
  assert.equal(history.averageDailyChange, Math.round(300_000 / 7));
  assert.equal(history.changePercent, 27.3);
  assert.equal(history.axisLabels.length, 7);
});

test("dark mode sidebar keeps brand mauve panel and header menus include plan badge and mark-all-read", () => {
  const shellCss = read("src/core/ui/user-shell.css");
  assert.match(shellCss, /:root\[data-theme="dark"\] \.user-shell \.user-sidebar[\s\S]*?background:\s*#4d2043/);
  assert.match(shellCss, /prefers-color-scheme: dark[\s\S]*?\.user-shell \.user-sidebar[\s\S]*?background:\s*#4d2043/);

  const shellTsx = read("src/core/ui/workspace-shell.tsx");
  assert.match(shellTsx, /user-plan-badge/);
  assert.match(shellTsx, /formatPlanLabel/);

  const notifTsx = read("src/core/ui/user-notification-menu.tsx");
  assert.match(notifTsx, /Đánh dấu đã đọc/);
  assert.match(notifTsx, /Xem tất cả thông báo/);
  assert.match(notifTsx, /user-notification-unread-dot/);

  const dashSections = read("src/app/(finance)/dashboard/dashboard-sections.tsx");
  assert.match(dashSections, /is-stub/);
  assert.doesNotMatch(dashSections, /Array\.from\(\{ length: 24 \}/);
});
