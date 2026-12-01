import { formatVnd, type Transaction } from "@picket/domain";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireApiSession } from "@/core/auth/require-api-session";
import {
  loadTransactionsInRange,
  loadWalletBalances,
  requestWalletBalances,
  monthStart,
  rebaseAccounts,
  shiftMonth,
} from "@/core/finance/load-window";
import {
  monthSummary,
  vietnamDate,
  categorySpending,
} from "@/core/finance/overview";
import { loadSpendingSplits } from "@/core/finance/load-spending-splits";
import { Icon } from "@/core/ui/workspace-shell";
import {
  Button,
  DataTable,
  KpiCard,
  PageHeader,
  PaperCard,
  TableAmount,
  TableIdentity,
  type DataColumn,
  type KitTone,
} from "@/core/ui/kit";
import { loadForecast, loadForecastSettings } from "@/features/forecast/load-forecast";
import { ForecastHomeCard } from "@/features/forecast/forecast-home-card";
import { ReceiptCalendar } from "@/core/ui/receipt-calendar";
import {
  BalancePrivacyProvider,
  BalanceVisibilityToggle,
} from "../balance-privacy";
import { DashboardMoney } from "./dashboard-money";
import { dailyCashflowSeries } from "./dashboard-data";
import {
  DashboardBudgets,
  DashboardEmptyTransactions,
  DashboardRecentHeading,
  DailyCashflowChart,
  type DashboardBudget,
} from "./dashboard-sections";
import "./dashboard.css";

const toneByKind: Record<Transaction["kind"], KitTone> = {
  income: "mint",
  expense: "peach",
  transfer: "blue",
  refund: "lilac",
};

const iconByKind: Record<Transaction["kind"], string> = {
  income: "transfer",
  expense: "receipt",
  transfer: "transfer",
  refund: "check",
};

const kindLabel: Record<Transaction["kind"], string> = {
  income: "Thu nhập",
  expense: "Thanh toán",
  transfer: "Chuyển ví",
  refund: "Hoàn tiền",
};

function transactionDateLabel(value: string, today: string) {
  const date = vietnamDate(value);
  if (date === today) return "Hôm nay";
  const yesterday = vietnamDate(
    new Date(Date.parse(`${today}T12:00:00+07:00`) - 86_400_000).toISOString(),
  );
  if (date === yesterday) return "Hôm qua";
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { api, accessToken } = await requireApiSession();
  // Independent reads start early so the page can reuse the current finance window.
  const forecastSettings = loadForecastSettings(api, accessToken);
  const balanceRequest = requestWalletBalances(api, accessToken);
  const query = await searchParams;
  const today = vietnamDate(new Date().toISOString());
  const currentMonth = today.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "")
    ? query.month!
    : currentMonth;
  // The selected month and forecast window are downloaded once and reused below.
  const forecastFrom = shiftMonth(currentMonth, -7);
  const from = monthStart(month < forecastFrom ? month : forecastFrom);
  const [
    { profile },
    { accounts },
    transactions,
    { receipts },
    { budgets },
    { categories },
    planning,
  ] = await Promise.all([
    api.currentProfile(accessToken),
    api.listAccounts(accessToken),
    loadTransactionsInRange(api, accessToken, { from }),
    api.listReceipts(accessToken),
    api.listBudgets(accessToken),
    api.listCategories(accessToken),
    api.getPlanning(accessToken, month),
  ]);
  if (!profile?.onboardingCompleted) redirect("/onboarding");

  const [balances, olderRecent] = await Promise.all([
    loadWalletBalances(api, accessToken, accounts, balanceRequest),
    // Fewer than six records in the window: extend the recent list further back.
    transactions.length < 6
      ? api.listTransactions(accessToken, { limit: 6 }).then((page) => page.transactions)
      : Promise.resolve(null),
  ]);
  const currencyAccounts = accounts.filter(
    (account) => account.currencyCode === profile.currencyCode,
  );
  const currencyAccountIds = new Set(currencyAccounts.map((account) => account.id));
  const currencyTransactions = transactions.filter((transaction) =>
    currencyAccountIds.has(transaction.accountId),
  );
  const summary = monthSummary(currencyTransactions, month);
  const monthTransactionCount = currencyTransactions.filter(
    (transaction) =>
      !transaction.deletedAt &&
      vietnamDate(transaction.occurredAt).slice(0, 7) === month,
  ).length;
  const monthlyNet = summary.income - summary.expense;
  const money = (amount: number, currencyCode = profile.currencyCode) =>
    currencyCode === "VND"
      ? formatVnd(amount)
      : new Intl.NumberFormat("vi-VN", {
          style: "currency",
          currency: currencyCode,
        }).format(amount);
  const totalBalance = currencyAccounts
    .filter((account) => !account.archived && !account.deletedAt)
    .reduce((sum, account) => sum + (balances[account.id] ?? 0), 0);
  const shift = (delta: number) => shiftMonth(month, delta);
  const recent = (olderRecent ?? transactions)
    .filter((transaction) => !transaction.deletedAt)
    .slice(0, 6);
  const activeBudgets = budgets.filter(
    (budget) => !budget.deletedAt && budget.active !== false,
  );
  const [forecastData, spendingSplits] = await Promise.all([
    loadForecast(
      api,
      accessToken,
      profile,
      rebaseAccounts(accounts, balances, transactions),
      transactions,
      forecastSettings,
    ),
    activeBudgets.length
      ? loadSpendingSplits(api, accessToken, transactions, month)
      : Promise.resolve([]),
  ]);

  const budgetProgress: DashboardBudget[] = activeBudgets.map((budget) => {
    const currencyCode = budget.currencyCode ?? "VND";
    const walletIds = new Set(
      accounts
        .filter((account) => account.currencyCode === currencyCode)
        .map((account) => account.id),
    );
    const spend = categorySpending(
      transactions.filter((transaction) => walletIds.has(transaction.accountId)),
      month,
      spendingSplits,
    ).find((item) => item.id === budget.categoryId)?.amount ?? 0;
    const name =
      categories.find((category) => category.id === budget.categoryId)?.name ??
      budget.name ??
      "Ngân sách";
    const limit =
      planning.periods.find((period) => period.budgetId === budget.id)?.limit ??
      budget.defaultLimit;
    return { id: budget.id, name, spent: spend, limit, currencyCode };
  });

  const dailyFlow = dailyCashflowSeries(
    currencyTransactions,
    month,
    currentMonth,
    today,
    vietnamDate,
  );

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const recentColumns: DataColumn<Transaction>[] = [
    {
      key: "transaction",
      label: "Giao dịch",
      render: (row) => (
        <TableIdentity
          title={row.title}
          secondary={`${kindLabel[row.kind]} · ${row.categoryId ? categoryNames.get(row.categoryId) ?? "Chưa phân loại" : "Chưa phân loại"} · ${accountNames.get(row.accountId) ?? "Ví"}`}
          icon={iconByKind[row.kind]}
          tone={toneByKind[row.kind]}
        />
      ),
    },
    {
      key: "category",
      label: "Danh mục",
      className: "dsh-table-optional",
      render: (row) => (
        <span className="dsh-category-label">
          {row.categoryId ? categoryNames.get(row.categoryId) ?? "Chưa phân loại" : "Chưa phân loại"}
        </span>
      ),
    },
    {
      key: "date",
      label: "Ngày",
      render: (row) => (
        <span className="dsh-date-label">
          {transactionDateLabel(row.occurredAt, today)}
        </span>
      ),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (row) => {
        const isIncome = row.kind === "income" || row.kind === "refund";
        const sign = isIncome ? "+" : row.kind === "expense" ? "−" : "↔";
        const currency = accounts.find((account) => account.id === row.accountId)?.currencyCode ?? profile.currencyCode;
        return (
          <TableAmount tone={isIncome ? "income" : row.kind === "expense" ? "expense" : "neutral"}>
            <DashboardMoney value={money(Math.abs(row.amount), currency)} sign={sign} />
          </TableAmount>
        );
      },
    },
  ];

  const monthLabel = `Tháng ${Number(month.slice(5))} · ${month.slice(0, 4)}`;

  return (
    <BalancePrivacyProvider initialHidden={profile.hideBalance}>
      <div className="dsh-page">
        <PageHeader
          className="dsh-page-header"
          eyebrow={monthLabel}
          title={`${greeting().text}, ${profile.displayName} ${greeting().icon}`}
          subtitle="Tổng quan số dư, thu chi và ngân sách của bạn."
          actions={
            <div className="dsh-month-control" aria-label="Chọn tháng">
              <Link href={`/dashboard?month=${shift(-1)}`} aria-label="Tháng trước">
                <Icon name="arrowLeft" />
              </Link>
              <span>{monthLabel}</span>
              <Link href={`/dashboard?month=${shift(1)}`} aria-label="Tháng sau">
                <Icon name="arrowRight" />
              </Link>
            </div>
          }
        />

        <nav className="dsh-quick-actions" aria-label="Thao tác nhanh">
          <Button href="/transactions#new" icon="plus" size="sm">
            Thêm giao dịch
          </Button>
          <Button href="/transactions/transfer" icon="transfer" size="sm" variant="secondary">
            Chuyển tiền
          </Button>
          <Button href="/receipts" icon="receipt" size="sm" variant="ghost">
            Hoá đơn
          </Button>
        </nav>

        <div className="dsh-grid">
          <PaperCard className="dsh-balance" serrated ariaLabel="Tổng số dư">
            <div className="dsh-balance-top">
              <p className="dsh-balance-label">Tổng số dư · {profile.currencyCode}</p>
              <BalanceVisibilityToggle />
            </div>
            <strong className="dsh-balance-amount">
              <DashboardMoney value={money(totalBalance)} />
            </strong>
            <Link href="/accounts" className="dsh-balance-wallets">
              <Icon name="wallet" />
              <span>
                {accounts.filter((account) => !account.archived && !account.deletedAt).length} ví của bạn
              </span>
            </Link>
            {accounts.some((account) => account.currencyCode !== profile.currencyCode) ? (
              <p className="dsh-balance-note">
                Ví khác tiền tệ được hiển thị riêng trong mục Ví, không cộng chung hoặc tự quy đổi.
              </p>
            ) : null}
            <Image
              src="/paper/picket-money-bloom-v2.png"
              alt=""
              width={120}
              height={120}
              priority
              className="dsh-balance-art"
            />
            <DailyCashflowChart
              points={dailyFlow}
              today={today}
              formatMoney={(amount) => money(amount)}
            />
          </PaperCard>

          <aside className="dsh-summary-side" aria-label="Thu chi tháng này">
            <KpiCard
              label="Thu nhập tháng này"
              value={<DashboardMoney value={money(summary.income)} />}
              helper="Tổng các khoản thu trong tháng"
              icon="transfer"
              tone="mint"
              delta="income"
            />
            <KpiCard
              label="Chi tiêu tháng này"
              value={<DashboardMoney value={money(summary.expense)} />}
              helper="Tổng các khoản chi trong tháng"
              icon="receipt"
              tone="blue"
              delta="expense"
            />
            <div className="dsh-compact-kpis">
              <div className="dsh-compact-kpi">
                <span>Giao dịch</span>
                <strong>{new Intl.NumberFormat("vi-VN").format(monthTransactionCount)} khoản</strong>
              </div>
              <div className="dsh-compact-kpi">
                <span>Số dư ròng</span>
                <strong className={monthlyNet >= 0 ? "dsh-net-positive" : "dsh-net-negative"}>
                  <DashboardMoney
                    value={money(Math.abs(monthlyNet))}
                    sign={monthlyNet > 0 ? "+" : monthlyNet < 0 ? "−" : ""}
                  />
                </strong>
              </div>
            </div>
          </aside>

          <section className="dsh-transactions" aria-labelledby="dsh-recent-heading">
            <div id="dsh-recent-heading">
              <DashboardRecentHeading />
            </div>
            <PaperCard className="dsh-transactions-paper" serrated>
              <DataTable
                rows={recent}
                columns={recentColumns}
                rowKey={(row) => row.id}
                caption="Giao dịch gần đây"
                empty={<DashboardEmptyTransactions />}
              />
            </PaperCard>
          </section>

          <section className="dsh-budgets" aria-label="Túi ngân sách">
            <DashboardBudgets
              budgets={budgetProgress}
              formatMoney={(amount, currency) => money(amount, currency)}
            />
          </section>

          <section className="dsh-forecast" aria-label="Dự báo cuối tháng">
            <ForecastHomeCard data={forecastData} />
          </section>

          <section className="dsh-calendar" aria-label="Lịch hóa đơn">
            <ReceiptCalendar
              dates={receipts.flatMap((receipt) =>
                receipt.purchasedAt ? [receipt.purchasedAt] : [],
              )}
              initialMonth={month}
            />
          </section>
        </div>
      </div>
    </BalancePrivacyProvider>
  );
}

/** Greeting by the user's local time in Vietnam (the server may run in UTC). */
function greeting(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" }).format(now),
  );
  if (hour >= 4 && hour < 11) return { text: "Chào buổi sáng", icon: "☀️" };
  if (hour >= 11 && hour < 14) return { text: "Chào buổi trưa", icon: "🌤️" };
  if (hour >= 14 && hour < 18) return { text: "Chào buổi chiều", icon: "🌇" };
  return { text: "Chào buổi tối", icon: "🌙" };
}
