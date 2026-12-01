import type { Budget } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { loadSpendingSplits } from "@/core/finance/load-spending-splits";
import {
  loadTransactionsInRange,
  monthEnd,
  monthStart,
} from "@/core/finance/load-window";
import { categorySpending, vietnamDate } from "@/core/finance/overview";
import {
  Badge,
  Button,
  PageHeader,
  PaperCard,
  ProgressBar,
} from "@/core/ui/kit";

import { MutationError } from "../finance-ui";
import {
  evaluateBudgetStatus,
  formatBudgetCurrency,
  pickBudgetIcon,
  pickBudgetTone,
  type BudgetPocketItem,
} from "./budget-helpers";
import {
  BudgetsFlashNotice,
  BudgetsGridSection,
  CreateBudgetSection,
} from "./budgets-client";
import "./budgets.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function BudgetsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const month = vietnamDate(new Date().toISOString()).slice(0, 7);
  const [{ budgets }, { categories }, rows, planning, { accounts }] =
    await Promise.all([
      api.listBudgets(accessToken),
      api.listCategories(accessToken),
      // This month only, plus the originals its refunds point at.
      loadTransactionsInRange(
        api,
        accessToken,
        { from: monthStart(month), to: monthEnd(month) },
        { refundOriginals: true },
      ),
      api.getPlanning(accessToken, month),
      api.listAccounts(accessToken),
    ]);
  const splits = await loadSpendingSplits(api, accessToken, rows, month);

  const spentFor = (budget: Budget) => {
    const wallets = new Set(
      accounts
        .filter((a) => a.currencyCode === (budget.currencyCode ?? "VND"))
        .map((a) => a.id),
    );
    return (
      categorySpending(
        rows.filter((t) => wallets.has(t.accountId)),
        month,
        splits,
      ).find((s) => s.id === budget.categoryId)?.amount ?? 0
    );
  };

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const periodLimitMap = new Map(
    planning.periods.map((p) => [p.budgetId, p.limit]),
  );

  const visibleBudgets = budgets.filter((b) => !b.deletedAt);
  const pocketItems: BudgetPocketItem[] = visibleBudgets.map((budget, index) => {
    const spent = spentFor(budget);
    const limit = periodLimitMap.get(budget.id) ?? budget.defaultLimit;
    const { percent, status } = evaluateBudgetStatus(
      budget.active,
      spent,
      limit,
      budget.alertPercent,
    );
    return {
      budget,
      categoryName: categoryMap.get(budget.categoryId) ?? "Danh mục chi tiêu",
      spent,
      limit,
      percent,
      status,
      tone: pickBudgetTone(index),
      icon: pickBudgetIcon(budget.name),
    };
  });

  const activeItems = pocketItems.filter((item) => item.budget.active);
  const primaryCurrency = activeItems[0]?.budget.currencyCode ?? "VND";
  const sameCurrencyActive = activeItems.filter(
    (item) => (item.budget.currencyCode ?? "VND") === primaryCurrency,
  );
  const totalSpent = sameCurrencyActive.reduce((sum, item) => sum + item.spent, 0);
  const totalLimit = sameCurrencyActive.reduce((sum, item) => sum + item.limit, 0);
  const totalPercent =
    totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

  const expenseCategories = categories.filter(
    (item) => item.kind === "expense" || item.kind === "both",
  );
  const { error } = await searchParams;
  const monthLabel = `Tháng ${Number(month.slice(5))} · ${month.slice(0, 4)}`;

  return (
    <div className="bdg-page">
      <PageHeader
        eyebrow={monthLabel}
        title="Túi ngân sách"
        subtitle="Đặt giới hạn chi tiêu theo danh mục để giữ nhịp tháng."
        actions={
          <>
            <Button href="/planning" variant="secondary" icon="calendar">
              Kế hoạch tháng
            </Button>
            <Button href="#new-budget" icon="plus">
              Tạo túi ngân sách
            </Button>
          </>
        }
      />

      <MutationError visible={Boolean(error)} />
      <BudgetsFlashNotice hasError={Boolean(error)} />

      <PaperCard className="bdg-summary-card" serrated ariaLabel="Tổng ngân sách tháng">
        <div className="bdg-summary-copy">
          <p className="bdg-summary-label">Ngân sách tháng · {primaryCurrency}</p>
          <strong
            className={`bdg-summary-spent${totalLimit > 0 && totalSpent > totalLimit ? " is-over" : ""}`}
          >
            {formatBudgetCurrency(totalSpent, primaryCurrency)}
          </strong>
          <p className="bdg-summary-total">
            trong {formatBudgetCurrency(totalLimit, primaryCurrency)} ({sameCurrencyActive.length} túi đang bật)
          </p>
        </div>

        <div className="bdg-summary-bar">
          <ProgressBar
            value={Math.max(0, totalSpent)}
            max={Math.max(1, totalLimit)}
            label={`Tổng mức sử dụng ngân sách ${monthLabel}`}
            tone="lilac"
          />
          <div className="bdg-summary-bar-meta">
            <span>{totalPercent}% đã sử dụng</span>
            {totalLimit > 0 && totalSpent > totalLimit ? (
              <Badge status="danger">
                Vượt {formatBudgetCurrency(totalSpent - totalLimit, primaryCurrency)}
              </Badge>
            ) : totalLimit > 0 ? (
              <Badge status="success">
                Còn {formatBudgetCurrency(totalLimit - totalSpent, primaryCurrency)}
              </Badge>
            ) : (
              <Badge status="neutral">Chưa đặt hạn mức</Badge>
            )}
          </div>
        </div>
      </PaperCard>

      <BudgetsGridSection items={pocketItems} monthLabel={monthLabel} />

      <CreateBudgetSection expenseCategories={expenseCategories} />
    </div>
  );
}
