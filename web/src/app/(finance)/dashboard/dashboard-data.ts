import type { Transaction } from "@picket/domain";

export type DailyFlowPoint = {
  date: string;
  label: string;
  amount: number;
};

export function dailyCashflowSeries(
  transactions: readonly Transaction[],
  month: string,
  currentMonth: string,
  today: string,
  dateInVietnam: (value: string) => string,
): DailyFlowPoint[] {
  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dayLimit =
    month === currentMonth
      ? Math.min(daysInMonth, Number(today.slice(8, 10)))
      : month < currentMonth
        ? daysInMonth
        : 0;
  const dailyMovement = new Map<string, number>();

  for (const transaction of transactions) {
    if (
      transaction.deletedAt ||
      transaction.kind === "transfer" ||
      dateInVietnam(transaction.occurredAt).slice(0, 7) !== month
    ) {
      continue;
    }
    const date = dateInVietnam(transaction.occurredAt);
    dailyMovement.set(date, (dailyMovement.get(date) ?? 0) + transaction.amount);
  }

  return Array.from({ length: dayLimit }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    const date = `${month}-${day}`;
    return {
      date,
      label: `${day}/${month.slice(5, 7)}`,
      amount: dailyMovement.get(date) ?? 0,
    };
  });
}
