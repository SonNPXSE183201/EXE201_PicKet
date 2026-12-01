import type { Transaction } from "@picket/domain";

function addCalendarDays(isoDate: string, delta: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + delta));
  return next.toISOString().slice(0, 10);
}

export const BALANCE_WINDOWS = [7, 30, 90] as const;
export type BalanceWindowDays = (typeof BALANCE_WINDOWS)[number];

export type BalanceDayPoint = {
  date: string;
  label: string;
  balance: number;
  heightPercent: number;
};

export type BalanceObservationsData = {
  days: BalanceWindowDays;
  startDay: string;
  endDay: string;
  previousDay: string;
  previousDayLabel: string;
  todayBalance: number;
  previousPeriodBalance: number;
  periodChange: number;
  averageDailyChange: number;
  changePercent: number | null;
  minBalance: number;
  maxBalance: number;
  points: BalanceDayPoint[];
  axisLabels: string[];
};

export function resolveBalanceDays(raw: string | undefined): BalanceWindowDays {
  if (raw === "7") return 7;
  if (raw === "90") return 90;
  return 30;
}

function shortDayLabel(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

function transactionNetEffect(
  transaction: Transaction,
  activeAccountIds: ReadonlySet<string>,
): number {
  if (transaction.deletedAt) return 0;
  let effect = 0;
  if (transaction.kind === "income" || transaction.kind === "refund") {
    if (activeAccountIds.has(transaction.accountId)) {
      effect += transaction.amount;
    }
  } else if (transaction.kind === "expense") {
    if (activeAccountIds.has(transaction.accountId)) {
      effect -= transaction.amount;
    }
  } else if (transaction.kind === "transfer") {
    if (activeAccountIds.has(transaction.accountId)) {
      effect -= transaction.amount;
    }
    if (
      transaction.destinationAccountId &&
      activeAccountIds.has(transaction.destinationAccountId)
    ) {
      effect += transaction.amount;
    }
  }
  return effect;
}

function pickAxisLabels(points: readonly { label: string }[], days: BalanceWindowDays): string[] {
  if (!points.length) return [];
  if (days === 7) return points.map((point) => point.label);
  const count = days === 30 ? 5 : 6;
  const labels: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const pointIndex = Math.round((index * (points.length - 1)) / (count - 1));
    labels.push(points[pointIndex].label);
  }
  return labels;
}

/**
 * Reconstructs end-of-day total balance for each Vietnam day in `[today - (days - 1) .. today]`
 * by subtracting subsequent transactions from the current wallet balances.
 */
export function reconstructBalanceHistory(input: {
  today: string;
  days: BalanceWindowDays;
  currentTotalBalance: number;
  activeAccountIds: ReadonlySet<string>;
  transactions: readonly Transaction[];
  dateInVietnam: (value: string) => string;
}): BalanceObservationsData {
  const {
    today,
    days,
    currentTotalBalance,
    activeAccountIds,
    transactions,
    dateInVietnam,
  } = input;

  const startDay = addCalendarDays(today, -(days - 1));
  const previousDay = addCalendarDays(startDay, -1);

  const dailyEffect = new Map<string, number>();
  let futureEffect = 0;

  for (const row of transactions) {
    if (row.deletedAt) continue;
    const effect = transactionNetEffect(row, activeAccountIds);
    if (effect === 0) continue;
    const day = dateInVietnam(row.occurredAt);
    if (day > today) {
      futureEffect += effect;
    } else if (day >= startDay) {
      dailyEffect.set(day, (dailyEffect.get(day) ?? 0) + effect);
    }
  }

  const rawPoints: Array<{ date: string; label: string; balance: number }> = new Array(days);
  let runningBalance = currentTotalBalance - futureEffect;

  for (let index = days - 1; index >= 0; index -= 1) {
    const date = addCalendarDays(startDay, index);
    rawPoints[index] = {
      date,
      label: shortDayLabel(date),
      balance: runningBalance,
    };
    runningBalance -= dailyEffect.get(date) ?? 0;
  }

  const previousPeriodBalance = runningBalance;
  const todayBalance = rawPoints[rawPoints.length - 1]?.balance ?? currentTotalBalance;
  const periodChange = todayBalance - previousPeriodBalance;
  const averageDailyChange = Math.round(periodChange / days);
  const changePercent =
    previousPeriodBalance !== 0
      ? Number(((periodChange / Math.abs(previousPeriodBalance)) * 100).toFixed(1))
      : null;

  const balances = rawPoints.map((point) => point.balance);
  const minBalance = balances.length ? Math.min(...balances) : 0;
  const maxBalance = balances.length ? Math.max(...balances) : 0;
  const span = maxBalance - minBalance;

  const points: BalanceDayPoint[] = rawPoints.map((point) => {
    const heightPercent =
      span === 0
        ? maxBalance === 0
          ? 12
          : 52
        : Math.round(24 + ((point.balance - minBalance) / span) * 76);
    return {
      ...point,
      heightPercent,
    };
  });

  return {
    days,
    startDay,
    endDay: today,
    previousDay,
    previousDayLabel: shortDayLabel(previousDay),
    todayBalance,
    previousPeriodBalance,
    periodChange,
    averageDailyChange,
    changePercent,
    minBalance,
    maxBalance,
    points,
    axisLabels: pickAxisLabels(points, days),
  };
}
