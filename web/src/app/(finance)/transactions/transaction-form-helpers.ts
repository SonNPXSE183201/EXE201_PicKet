import type {
  Budget,
  FinancialAccount,
  Transaction,
  TransactionSplit,
} from "@picket/domain";
import { categorySpending, vietnamDate } from "@/core/finance/overview";

export interface DuplicateCandidate {
  id: string;
  title: string;
  note: string;
  amount: number;
  kind: Transaction["kind"];
  date: string;
  accountName: string;
}

export interface BudgetGuard {
  budgetId: string;
  name: string;
  categoryId: string;
  currencyCode: string;
  limit: number;
  spent: number;
  alertPercent: number;
  month: string;
}

export type BudgetCheckResult =
  | {
      level: "over";
      budget: BudgetGuard;
      projected: number;
      excess: number;
      percent: number;
    }
  | {
      level: "warning";
      budget: BudgetGuard;
      projected: number;
      remaining: number;
      percent: number;
    };

export function normalizeComparableText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function textsAreSimilar(left: string, right: string): boolean {
  const a = normalizeComparableText(left);
  const b = normalizeComparableText(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 3 && longer.includes(shorter)) return true;

  const tokensA = new Set(a.split(" ").filter((token) => token.length >= 2));
  const tokensB = new Set(b.split(" ").filter((token) => token.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let shared = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) shared += 1;
  }
  const minTokens = Math.min(tokensA.size, tokensB.size);
  return shared / minTokens >= 0.5;
}

export function findPossibleDuplicate(
  draft: {
    kind: string;
    amount: number;
    date: string;
    title: string;
    note: string;
    excludeId?: string;
  },
  candidates: DuplicateCandidate[],
): DuplicateCandidate | null {
  if (!Number.isSafeInteger(draft.amount) || draft.amount <= 0) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return null;

  const hasDraftNote = normalizeComparableText(draft.note).length > 0;
  const hasDraftTitle = normalizeComparableText(draft.title).length > 0;
  if (!hasDraftNote && !hasDraftTitle) return null;

  for (const candidate of candidates) {
    if (draft.excludeId && candidate.id === draft.excludeId) continue;
    if (candidate.kind !== draft.kind) continue;
    if (candidate.amount !== draft.amount) continue;
    if (candidate.date !== draft.date) continue;

    const hasCandidateNote = normalizeComparableText(candidate.note).length > 0;
    if (hasDraftNote && hasCandidateNote) {
      if (textsAreSimilar(draft.note, candidate.note)) return candidate;
    }
    if (hasDraftTitle && textsAreSimilar(draft.title, candidate.title)) {
      return candidate;
    }
    if (
      textsAreSimilar(
        `${draft.title} ${draft.note}`,
        `${candidate.title} ${candidate.note}`,
      )
    ) {
      return candidate;
    }
  }
  return null;
}

export function evaluateOverBudget(
  draft: {
    kind: string;
    amount: number;
    categoryId: string;
    date: string;
    currencyCode: string;
    previousAmountInSameBudget?: number;
  },
  budgets: BudgetGuard[],
): BudgetCheckResult | null {
  if (draft.kind !== "expense") return null;
  if (!Number.isSafeInteger(draft.amount) || draft.amount <= 0) return null;
  if (!draft.categoryId || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return null;

  const month = draft.date.slice(0, 7);
  const budget = budgets.find(
    (item) =>
      item.categoryId === draft.categoryId &&
      item.month === month &&
      item.currencyCode === draft.currencyCode &&
      item.limit > 0,
  );
  if (!budget) return null;

  const baseSpent = Math.max(
    0,
    budget.spent - (draft.previousAmountInSameBudget ?? 0),
  );
  const projected = baseSpent + draft.amount;
  const percent = Math.round((projected / budget.limit) * 100);

  if (projected > budget.limit) {
    return {
      level: "over",
      budget,
      projected,
      excess: projected - budget.limit,
      percent,
    };
  }
  if (projected * 100 >= budget.limit * budget.alertPercent) {
    return {
      level: "warning",
      budget,
      projected,
      remaining: budget.limit - projected,
      percent,
    };
  }
  return null;
}

export function buildMonthlyBudgetGuards(input: {
  budgets: Budget[];
  periods: ReadonlyArray<{ budgetId: string; limit: number }>;
  accounts: FinancialAccount[];
  transactions: Transaction[];
  splits: Pick<TransactionSplit, "transactionId" | "categoryId" | "amount">[];
  month: string;
}): BudgetGuard[] {
  const guards: BudgetGuard[] = [];
  for (const budget of input.budgets) {
    if (!budget.active || budget.deletedAt) continue;
    const currencyCode = budget.currencyCode ?? "VND";
    const limit =
      input.periods.find((period) => period.budgetId === budget.id)?.limit ??
      budget.defaultLimit;
    if (!Number.isFinite(limit) || limit <= 0) continue;

    const walletIds = new Set(
      input.accounts
        .filter((account) => account.currencyCode === currencyCode)
        .map((account) => account.id),
    );
    const spent =
      categorySpending(
        input.transactions.filter((tx) => walletIds.has(tx.accountId)),
        input.month,
        input.splits,
      ).find((item) => item.id === budget.categoryId)?.amount ?? 0;

    guards.push({
      budgetId: budget.id,
      name: budget.name,
      categoryId: budget.categoryId,
      currencyCode,
      limit,
      spent,
      alertPercent: budget.alertPercent ?? 80,
      month: input.month,
    });
  }
  return guards;
}

export function buildDuplicateCandidates(
  rows: Transaction[],
  byAccount: Record<string, string>,
): DuplicateCandidate[] {
  const seen = new Set<string>();
  const result: DuplicateCandidate[] = [];
  for (const row of rows) {
    if (row.deletedAt || seen.has(row.id)) continue;
    seen.add(row.id);
    result.push({
      id: row.id,
      title: row.title,
      note: row.note ?? "",
      amount: row.amount,
      kind: row.kind,
      date: vietnamDate(row.occurredAt),
      accountName: byAccount[row.accountId] ?? "Ví",
    });
  }
  return result;
}
