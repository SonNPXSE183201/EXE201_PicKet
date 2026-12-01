import { formatVnd } from "@picket/domain";
import Image from "next/image";
import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadSpendingSplits } from "@/core/finance/load-spending-splits";
import {
  loadTransactionsInRange,
  monthEnd,
  monthStart,
} from "@/core/finance/load-window";
import { categorySpending, vietnamDate } from "@/core/finance/overview";
import {
  Button,
  EmptyState,
  IconTile,
  KpiCard,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";
import {
  addCalendarDays,
  buildBudgetSnapshots,
  buildWeeklyStoryData,
  resolveWeekStart,
  vietnamDayEnd,
  vietnamDayStart,
} from "./weekly-data";
import "./weekly.css";

type SearchParams = { week?: string };

export default async function WeeklyStoryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { api, accessToken } = await requireApiSession();
  const query = await searchParams;
  const today = vietnamDate(new Date().toISOString());
  const weekStart = resolveWeekStart(query.week, today);
  const weekEnd = addCalendarDays(weekStart, 6);
  const prevWeekStart = addCalendarDays(weekStart, -7);
  const budgetMonth = weekEnd.slice(0, 7);

  const rangeFromCandidate = vietnamDayStart(prevWeekStart);
  const budgetMonthStart = monthStart(budgetMonth);
  const from = rangeFromCandidate < budgetMonthStart ? rangeFromCandidate : budgetMonthStart;

  const rangeToCandidate = vietnamDayEnd(weekEnd);
  const budgetMonthEnd = monthEnd(budgetMonth);
  const to = rangeToCandidate > budgetMonthEnd ? rangeToCandidate : budgetMonthEnd;

  const [
    { profile },
    { accounts },
    allTransactions,
    { budgets },
    { categories },
    planning,
    { receipts },
  ] = await Promise.all([
    api.currentProfile(accessToken),
    api.listAccounts(accessToken),
    loadTransactionsInRange(api, accessToken, { from, to }, { refundOriginals: true }),
    api.listBudgets(accessToken),
    api.listCategories(accessToken),
    api.getPlanning(accessToken, budgetMonth),
    api.listReceipts(accessToken),
  ]);

  const currency = profile?.currencyCode ?? "VND";
  const walletIds = new Set(
    accounts
      .filter((account) => account.currencyCode === currency)
      .map((account) => account.id),
  );
  const currencyTransactions = allTransactions.filter((transaction) =>
    walletIds.has(transaction.accountId),
  );

  // Gather unique months touched by prev week, current week, and budget month so splits are loaded once per month.
  const splitMonths = [
    ...new Set([prevWeekStart.slice(0, 7), weekStart.slice(0, 7), budgetMonth]),
  ];
  const splitLists = await Promise.all(
    splitMonths.map((month) =>
      loadSpendingSplits(api, accessToken, currencyTransactions, month),
    ),
  );
  const splits = splitLists.flat();

  const monthlyCategoryTotals = new Map(
    categorySpending(currencyTransactions, budgetMonth, splits).map((item) => [
      item.id,
      item.amount,
    ]),
  );
  const activeBudgets = buildBudgetSnapshots({
    budgets,
    currency,
    categories,
    planningPeriods: planning.periods,
    categorySpendById: monthlyCategoryTotals,
  });

  const money = (amount: number) =>
    currency === "VND"
      ? formatVnd(amount)
      : new Intl.NumberFormat("vi-VN", {
          style: "currency",
          currency,
        }).format(amount);

  const story = buildWeeklyStoryData({
    weekStart,
    today,
    transactions: currencyTransactions,
    splits,
    budgets: activeBudgets,
    categories,
    receipts,
    dateInVietnam: vietnamDate,
    formatMoney: money,
  });

  const expenseHelper =
    story.expenseChangePercent !== null
      ? story.expenseChangePercent === 0
        ? "Không đổi so với tuần trước"
        : `${story.expenseChangePercent > 0 ? "+" : "−"}${Math.abs(story.expenseChangePercent)}% so với tuần trước`
      : story.current.expense > 0
        ? "Tuần trước chưa có khoản chi"
        : "Chưa có khoản chi trong tuần";

  const expenseDeltaTone =
    story.expenseChangePercent === null
      ? "neutral"
      : story.expenseChangePercent <= 0
        ? "income"
        : "expense";

  return (
    <div className="wk-page">
      <PageHeader
        title="Tổng kết tuần"
        subtitle="Một nhịp nhìn lại để bạn điều chỉnh nhẹ nhàng."
        actions={
          <nav className="wk-week-control" aria-label="Chọn tuần">
            <Link
              href={`/insights/weekly?week=${story.prevWeekStart}`}
              aria-label="Tuần trước"
            >
              <Icon name="arrowLeft" />
            </Link>
            <span>{story.rangeLabel}</span>
            {story.canGoNext ? (
              <Link
                href={`/insights/weekly?week=${story.nextWeekStart}`}
                aria-label="Tuần sau"
              >
                <Icon name="arrowRight" />
              </Link>
            ) : (
              <span className="wk-week-disabled" aria-disabled="true" aria-label="Đang ở tuần hiện tại">
                <Icon name="arrowRight" />
              </span>
            )}
          </nav>
        }
      />

      <div className="wk-intro">
        <p className="wk-intro-eyebrow">{story.rangeLabel}</p>
        <h2>Tuần của bạn</h2>
        <p>
          {story.current.transactionCount > 0
            ? `Bạn đã ghi nhận ${story.current.transactionCount} giao dịch trong tuần${story.isCurrentWeek ? " này" : " qua"}.`
            : "Chưa có giao dịch nào được ghi nhận trong khoảng thời gian này."}
        </p>
      </div>

      <PaperCard className="wk-stage" ariaLabel="Tóm tắt tuần">
        <div className="wk-hero">
          <div className="wk-hero-copy">
            <p className="wk-hero-eyebrow">MỘT NHỊP NHÌN LẠI</p>
            <h3 className="wk-hero-title">{story.heroTitle}</h3>
            <p className="wk-hero-subtitle">{story.heroSubtitle}</p>
          </div>
          <Image
            src="/paper/month-close-scene-v1.webp"
            alt=""
            width={112}
            height={112}
            priority
            className="wk-hero-art"
          />
        </div>

        <section className="wk-kpis" aria-label="Chỉ số trong tuần">
          <KpiCard
            label="Tổng thu"
            value={money(story.current.income)}
            helper={
              story.current.incomeCount > 0
                ? `${story.current.incomeCount} khoản thu`
                : "Chưa có khoản thu"
            }
            icon="transfer"
            tone="mint"
            delta={story.current.income > 0 ? "income" : "neutral"}
          />
          <KpiCard
            label="Tổng chi"
            value={money(story.current.expense)}
            helper={expenseHelper}
            icon="receipt"
            tone="peach"
            delta={expenseDeltaTone}
          />
          <KpiCard
            label="Túi còn lại"
            value={money(story.remainingBudgetTotal)}
            helper={
              story.activeBudgetCount > 0
                ? `Trong ${story.activeBudgetCount} túi ngân sách`
                : "Chưa có túi ngân sách đang bật"
            }
            icon="wallet"
            tone="lilac"
          />
        </section>
      </PaperCard>

      <PaperCard className="wk-highlights-card" ariaLabel="Điểm đáng chú ý">
        <SectionHeading title="Điểm đáng chú ý" href="/insights" actionLabel="Thống kê tháng" />
        {story.highlights.length > 0 ? (
          <ul className="wk-highlights-list">
            {story.highlights.map((item) => (
              <li key={item.id}>
                <Link className="wk-highlight-link" href={item.href}>
                  <IconTile icon={item.icon} tone={item.tone} />
                  <span className="wk-highlight-copy">
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </span>
                  <span className="wk-highlight-arrow" aria-hidden="true">
                    <Icon name="chevronRight" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="sparkle"
            title="Chưa có điểm nổi bật trong tuần"
            description="Khi bạn ghi giao dịch, đặt túi ngân sách hoặc chụp hoá đơn, các gợi ý nổi bật sẽ hiện ở đây."
            action={
              <Button href="/transactions#new" icon="plus" size="sm">
                Thêm giao dịch
              </Button>
            }
          />
        )}
      </PaperCard>

      <div className="wk-nav-strip">
        <Button href="/insights" variant="secondary" size="sm" icon="chart">
          Thống kê tháng
        </Button>
        <Button href="/insights/balance" variant="secondary" size="sm" icon="trendUp">
          Quan sát số dư
        </Button>
      </div>

      <p className="wk-foot-note">
        Tổng hợp từ giao dịch đã lưu theo giờ Việt Nam (Thứ 2 – Chủ nhật), đã trừ hoàn tiền và chỉ gồm các ví dùng {currency}.
      </p>
    </div>
  );
}
