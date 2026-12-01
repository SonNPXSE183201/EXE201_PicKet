import type {
  Budget,
  Category,
  ReceiptRecord,
  Transaction,
  TransactionSplit,
} from "@picket/domain";

export type WeekPeriodTotals = {
  income: number;
  incomeCount: number;
  expense: number;
  expenseCount: number;
  transactionCount: number;
  net: number;
};

export type WeeklyHighlight = {
  id: string;
  icon: string;
  tone: "mint" | "peach" | "lilac" | "blue";
  title: string;
  detail: string;
  href: string;
};

export type ActiveBudgetSnapshot = {
  id: string;
  categoryId: string;
  name: string;
  limit: number;
  spent: number;
  alertPercent: number;
};

export type WeeklyStoryResult = {
  weekStart: string;
  weekEnd: string;
  prevWeekStart: string;
  prevWeekEnd: string;
  nextWeekStart: string;
  canGoNext: boolean;
  isCurrentWeek: boolean;
  rangeLabel: string;
  current: WeekPeriodTotals;
  previous: WeekPeriodTotals;
  expenseDelta: number;
  expenseChangePercent: number | null;
  remainingBudgetTotal: number;
  activeBudgetCount: number;
  heroTitle: string;
  heroSubtitle: string;
  highlights: WeeklyHighlight[];
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Adds whole calendar days to a `YYYY-MM-DD` date string without timezone drift. */
export function addCalendarDays(isoDate: string, delta: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + delta));
  return next.toISOString().slice(0, 10);
}

/** Returns the Monday (`YYYY-MM-DD`) of the ISO week containing `isoDate`. */
export function mondayOfWeek(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const offset = (utc.getUTCDay() + 6) % 7;
  return addCalendarDays(isoDate, -offset);
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Resolves a query `week` parameter to a Monday date, capped at the current Vietnam week. */
export function resolveWeekStart(weekParam: string | undefined, today: string): string {
  const currentMonday = mondayOfWeek(today);
  if (!weekParam || !isValidIsoDate(weekParam)) return currentMonday;
  const snapped = mondayOfWeek(weekParam);
  return snapped > currentMonday ? currentMonday : snapped;
}

/** Formats a Mon–Sun range label like `03 – 09 THÁNG 11` or `29/10 – 04/11`. */
export function formatWeekRangeLabel(weekStart: string, weekEnd: string, today: string): string {
  const [sy, sm, sd] = weekStart.split("-");
  const [ey, em, ed] = weekEnd.split("-");
  const currentYear = today.slice(0, 4);
  if (sy === ey && sm === em) {
    const yearSuffix = ey !== currentYear ? `, ${ey}` : "";
    return `${sd} – ${ed} tháng ${Number(em)}${yearSuffix}`;
  }
  if (sy === ey) {
    const yearSuffix = ey !== currentYear ? `/${ey}` : "";
    return `${sd}/${sm} – ${ed}/${em}${yearSuffix}`;
  }
  return `${sd}/${sm}/${sy} – ${ed}/${em}/${ey}`;
}

export function vietnamDayStart(isoDate: string): string {
  return `${isoDate}T00:00:00+07:00`;
}

export function vietnamDayEnd(isoDate: string): string {
  return `${isoDate}T23:59:59.999+07:00`;
}

function summarizeRange(
  transactions: readonly Transaction[],
  fromDay: string,
  toDay: string,
  dateInVietnam: (value: string) => string,
): WeekPeriodTotals {
  let income = 0;
  let incomeCount = 0;
  let expense = 0;
  let expenseCount = 0;
  let transactionCount = 0;

  for (const row of transactions) {
    if (row.deletedAt) continue;
    const day = dateInVietnam(row.occurredAt);
    if (day < fromDay || day > toDay) continue;
    transactionCount += 1;
    if (row.kind === "expense") {
      expense += row.amount;
      expenseCount += 1;
    } else if (row.kind === "refund") {
      expense -= row.amount;
    } else if (row.kind === "income") {
      if (row.refundOfTransactionId) {
        expense -= row.amount;
      } else {
        income += row.amount;
        incomeCount += 1;
      }
    }
  }

  return {
    income,
    incomeCount,
    expense,
    expenseCount,
    transactionCount,
    net: income - expense,
  };
}

function categorySpendingInRange(
  transactions: readonly Transaction[],
  splits: readonly Pick<TransactionSplit, "transactionId" | "categoryId" | "amount">[],
  fromDay: string,
  toDay: string,
  dateInVietnam: (value: string) => string,
): Map<string, number> {
  const live = transactions.filter((row) => !row.deletedAt);
  const byId = new Map(live.map((row) => [row.id, row]));
  const parts = new Map<string, Array<Pick<TransactionSplit, "categoryId" | "amount">>>();
  for (const part of splits) {
    const existing = parts.get(part.transactionId);
    if (existing) existing.push(part);
    else parts.set(part.transactionId, [part]);
  }
  const allocation = (row: Transaction) => {
    const rowParts = parts.get(row.id);
    return rowParts?.length
      ? rowParts
      : [{ categoryId: row.categoryId ?? "uncategorized", amount: row.amount }];
  };

  const totals = new Map<string, number>();
  for (const row of live) {
    const day = dateInVietnam(row.occurredAt);
    if (day < fromDay || day > toDay) continue;
    if (row.kind === "expense") {
      for (const part of allocation(row)) {
        totals.set(part.categoryId, (totals.get(part.categoryId) ?? 0) + part.amount);
      }
    } else if (
      (row.kind === "refund" || row.kind === "income") &&
      row.refundOfTransactionId
    ) {
      const original = byId.get(row.refundOfTransactionId);
      if (!original || original.kind !== "expense" || original.amount <= 0) continue;
      const explicit = parts.get(row.id);
      const refundParts = explicit?.length
        ? explicit
        : allocation(original).map((part) => ({
            categoryId: part.categoryId,
            amount: Math.round((row.amount * part.amount) / original.amount),
          }));
      for (const part of refundParts) {
        totals.set(part.categoryId, (totals.get(part.categoryId) ?? 0) - part.amount);
      }
    }
  }
  return totals;
}

export function buildWeeklyStoryData(input: {
  weekStart: string;
  today: string;
  transactions: readonly Transaction[];
  splits: readonly Pick<TransactionSplit, "transactionId" | "categoryId" | "amount">[];
  budgets: readonly ActiveBudgetSnapshot[];
  categories: readonly Pick<Category, "id" | "name">[];
  receipts: readonly Pick<
    ReceiptRecord,
    "id" | "merchant" | "purchasedAt" | "createdAt" | "reviewRequired" | "status" | "deletedAt"
  >[];
  dateInVietnam: (value: string) => string;
  formatMoney: (amount: number) => string;
}): WeeklyStoryResult {
  const {
    weekStart,
    today,
    transactions,
    splits,
    budgets,
    categories,
    receipts,
    dateInVietnam,
    formatMoney,
  } = input;

  const weekEnd = addCalendarDays(weekStart, 6);
  const prevWeekStart = addCalendarDays(weekStart, -7);
  const prevWeekEnd = addCalendarDays(weekStart, -1);
  const nextWeekStart = addCalendarDays(weekStart, 7);
  const currentMonday = mondayOfWeek(today);
  const canGoNext = nextWeekStart <= currentMonday;
  const isCurrentWeek = weekStart === currentMonday;
  const rangeLabel = formatWeekRangeLabel(weekStart, weekEnd, today);

  const current = summarizeRange(transactions, weekStart, weekEnd, dateInVietnam);
  const previous = summarizeRange(transactions, prevWeekStart, prevWeekEnd, dateInVietnam);
  const expenseDelta = current.expense - previous.expense;
  const expenseChangePercent =
    previous.expense > 0
      ? Math.round(((current.expense - previous.expense) / previous.expense) * 100)
      : null;

  const remainingBudgetTotal = budgets.reduce(
    (sum, budget) => sum + Math.max(0, budget.limit - budget.spent),
    0,
  );

  let heroTitle: string;
  let heroSubtitle: string;
  if (current.transactionCount === 0) {
    heroTitle = "Tuần này chưa có giao dịch nào";
    heroSubtitle = "Khi bạn ghi nhận thu chi, bản tổng kết tuần sẽ xuất hiện tại đây.";
  } else if (previous.expense > 0 && expenseDelta < 0) {
    heroTitle = "Bạn đã chi tiêu có kế hoạch hơn ✨";
    heroSubtitle = `Chi ít hơn ${formatMoney(Math.abs(expenseDelta))} so với tuần trước.`;
  } else if (previous.expense > 0 && expenseDelta > 0) {
    heroTitle = "Chi tiêu tuần này cao hơn tuần trước";
    heroSubtitle = `Chi nhiều hơn ${formatMoney(expenseDelta)} so với tuần trước.`;
  } else if (previous.expense > 0 && expenseDelta === 0) {
    heroTitle = "Chi tiêu ổn định so với tuần trước";
    heroSubtitle = `Tổng chi giữ nguyên ở mức ${formatMoney(current.expense)}.`;
  } else if (current.expense > 0) {
    heroTitle = "Nhịp chi tiêu tuần này";
    heroSubtitle = `Tổng chi ${formatMoney(current.expense)}; tuần trước chưa có khoản chi để so sánh.`;
  } else {
    heroTitle = "Một tuần chưa phát sinh khoản chi";
    heroSubtitle = `Bạn đã ghi nhận ${formatMoney(current.income)} thu nhập trong tuần.`;
  }

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const currentCategorySpend = categorySpendingInRange(
    transactions,
    splits,
    weekStart,
    weekEnd,
    dateInVietnam,
  );
  const prevCategorySpend = categorySpendingInRange(
    transactions,
    splits,
    prevWeekStart,
    prevWeekEnd,
    dateInVietnam,
  );

  const highlights: WeeklyHighlight[] = [];

  // 1. Budget kept / warning / over highlight
  if (budgets.length > 0) {
    const overBudgets = budgets
      .filter((budget) => budget.limit > 0 && budget.spent > budget.limit)
      .sort((a, b) => (b.spent - b.limit) - (a.spent - a.limit));
    const warningBudgets = budgets
      .filter(
        (budget) =>
          budget.limit > 0 &&
          budget.spent <= budget.limit &&
          budget.spent * 100 >= budget.limit * budget.alertPercent,
      )
      .sort((a, b) => b.spent / b.limit - a.spent / a.limit);

    if (overBudgets.length > 0) {
      const top = overBudgets[0];
      highlights.push({
        id: `budget-over:${top.id}`,
        icon: "alert",
        tone: "peach",
        title: `Ngân sách ${top.name} đã vượt hạn mức`,
        detail: `Vượt ${formatMoney(top.spent - top.limit)} so với dự kiến ${formatMoney(top.limit)}`,
        href: "/budgets",
      });
    } else if (warningBudgets.length > 0) {
      const top = warningBudgets[0];
      const pct = Math.round((top.spent / top.limit) * 100);
      highlights.push({
        id: `budget-warn:${top.id}`,
        icon: "alert",
        tone: "peach",
        title: `Ngân sách ${top.name} gần chạm giới hạn`,
        detail: `Đã dùng ${pct}% · còn lại ${formatMoney(Math.max(0, top.limit - top.spent))}`,
        href: "/budgets",
      });
    } else {
      const kept = [...budgets].sort((a, b) => {
        const aDrop =
          (prevCategorySpend.get(a.categoryId) ?? 0) -
          (currentCategorySpend.get(a.categoryId) ?? 0);
        const bDrop =
          (prevCategorySpend.get(b.categoryId) ?? 0) -
          (currentCategorySpend.get(b.categoryId) ?? 0);
        if (bDrop !== aDrop) return bDrop - aDrop;
        return b.spent - a.spent;
      })[0];
      const catDelta =
        (currentCategorySpend.get(kept.categoryId) ?? 0) -
        (prevCategorySpend.get(kept.categoryId) ?? 0);
      highlights.push({
        id: `budget-kept:${kept.id}`,
        icon: "check",
        tone: "mint",
        title: `Bạn giữ được ngân sách ${kept.name}`,
        detail:
          catDelta < 0
            ? `−${formatMoney(Math.abs(catDelta))} so với tuần trước`
            : `Còn lại ${formatMoney(Math.max(0, kept.limit - kept.spent))} trong tháng`,
        href: "/budgets",
      });
    }
  }

  // 2. Receipts awaiting review
  const pendingReceipts = receipts
    .filter(
      (receipt) =>
        !receipt.deletedAt &&
        (receipt.reviewRequired || receipt.status === "review_required"),
    )
    .sort((left, right) => {
      const leftDate = left.purchasedAt ?? left.createdAt;
      const rightDate = right.purchasedAt ?? right.createdAt;
      return rightDate.localeCompare(leftDate);
    });

  if (pendingReceipts.length > 0) {
    const latest = pendingReceipts[0];
    const receiptDay = dateInVietnam(latest.purchasedAt ?? latest.createdAt);
    const shortDate = `${receiptDay.slice(8, 10)}/${receiptDay.slice(5, 7)}`;
    const merchant = latest.merchant?.trim() || "Hoá đơn chưa có tên";
    highlights.push({
      id: `receipts-review:${pendingReceipts.length}`,
      icon: "receipt",
      tone: "peach",
      title:
        pendingReceipts.length === 1
          ? "Một hoá đơn đang chờ xác nhận"
          : `${pendingReceipts.length} hoá đơn đang chờ xác nhận`,
      detail: `${merchant} · ${shortDate}`,
      href: pendingReceipts.length === 1 ? `/receipts/${latest.id}` : "/review-inbox",
    });
  }

  // 3. Biggest category spending change vs previous week
  const allCategoryIds = new Set([
    ...currentCategorySpend.keys(),
    ...prevCategorySpend.keys(),
  ]);
  let biggestChange: { categoryId: string; delta: number; currentAmount: number } | null = null;
  for (const categoryId of allCategoryIds) {
    const currVal = currentCategorySpend.get(categoryId) ?? 0;
    const prevVal = prevCategorySpend.get(categoryId) ?? 0;
    const delta = currVal - prevVal;
    if (delta === 0) continue;
    if (!biggestChange || Math.abs(delta) > Math.abs(biggestChange.delta)) {
      biggestChange = { categoryId, delta, currentAmount: currVal };
    }
  }

  if (biggestChange) {
    const catName =
      biggestChange.categoryId === "uncategorized"
        ? "Chưa phân loại"
        : categoryNames.get(biggestChange.categoryId) ?? "Danh mục khác";
    if (biggestChange.delta < 0) {
      highlights.push({
        id: `cat-change:${biggestChange.categoryId}`,
        icon: "trendDown",
        tone: "mint",
        title: `Chi cho ${catName} giảm nhiều nhất`,
        detail: `−${formatMoney(Math.abs(biggestChange.delta))} so với tuần trước`,
        href: "/insights",
      });
    } else {
      highlights.push({
        id: `cat-change:${biggestChange.categoryId}`,
        icon: "trendUp",
        tone: "lilac",
        title: `Chi cho ${catName} tăng nhiều nhất`,
        detail: `+${formatMoney(biggestChange.delta)} so với tuần trước`,
        href: "/insights",
      });
    }
  }

  // 4. Weekly net savings / balance direction
  if (current.net > 0) {
    highlights.push({
      id: "week-net:positive",
      icon: "sparkle",
      tone: "lilac",
      title: "Bạn đã dành dụm thêm trong tuần",
      detail: `+${formatMoney(current.net)} chênh lệch thu – chi`,
      href: "/insights/balance",
    });
  } else if (current.net < 0 && highlights.length < 3) {
    highlights.push({
      id: "week-net:negative",
      icon: "chart",
      tone: "blue",
      title: "Chi tiêu đang cao hơn thu nhập tuần này",
      detail: `Chênh lệch −${formatMoney(Math.abs(current.net))}`,
      href: "/transactions",
    });
  }

  return {
    weekStart,
    weekEnd,
    prevWeekStart,
    prevWeekEnd,
    nextWeekStart,
    canGoNext,
    isCurrentWeek,
    rangeLabel,
    current,
    previous,
    expenseDelta,
    expenseChangePercent,
    remainingBudgetTotal,
    activeBudgetCount: budgets.length,
    heroTitle,
    heroSubtitle,
    highlights: highlights.slice(0, 4),
  };
}

export function buildBudgetSnapshots(input: {
  budgets: readonly Budget[];
  currency: string;
  categories: readonly Pick<Category, "id" | "name">[];
  planningPeriods: readonly { budgetId: string; limit: number }[];
  categorySpendById: Map<string, number>;
}): ActiveBudgetSnapshot[] {
  const categoryNames = new Map(input.categories.map((category) => [category.id, category.name]));
  const periodLimitByBudget = new Map(
    input.planningPeriods.map((period) => [period.budgetId, period.limit]),
  );

  return input.budgets
    .filter(
      (budget) =>
        !budget.deletedAt &&
        budget.active !== false &&
        (budget.currencyCode ?? "VND") === input.currency,
    )
    .map((budget) => ({
      id: budget.id,
      categoryId: budget.categoryId,
      name: categoryNames.get(budget.categoryId) ?? budget.name ?? "Ngân sách",
      limit: periodLimitByBudget.get(budget.id) ?? budget.defaultLimit,
      spent: input.categorySpendById.get(budget.categoryId) ?? 0,
      alertPercent: budget.alertPercent || 80,
    }));
}
