import { Button, EmptyState, Field, FilterBar, KpiCard, PageHeader, PaperCard, ProgressBar, SectionHeading } from "@/core/ui/kit";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadTransactionsInRange, monthEnd, monthStart } from "@/core/finance/load-window";
import { monthSummary, vietnamDate, categorySpending } from "@/core/finance/overview";
import { loadSpendingSplits } from "@/core/finance/load-spending-splits";
import "./insights.css";

type SearchParams = { month?: string };

export default async function InsightsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { api, accessToken } = await requireApiSession();
  const query = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "")
    ? query.month!
    : vietnamDate(new Date().toISOString()).slice(0, 7);
  const [allRows, { categories }, { accounts }, { profile }] = await Promise.all([
    loadTransactionsInRange(api, accessToken, { from: monthStart(month), to: monthEnd(month) }, { refundOriginals: true }),
    api.listCategories(accessToken),
    api.listAccounts(accessToken),
    api.currentProfile(accessToken),
  ]);
  const currency = profile?.currencyCode ?? "VND";
  const wallets = new Set(accounts.filter((account) => account.currencyCode === currency).map((account) => account.id));
  const rows = allRows.filter((transaction) => wallets.has(transaction.accountId));
  const summary = monthSummary(rows, month);
  const spending = categorySpending(rows, month, await loadSpendingSplits(api, accessToken, rows, month));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const money = (amount: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency }).format(amount);
  const monthLabel = `Tháng ${Number(month.slice(5))} · ${month.slice(0, 4)}`;
  const weeks = Array.from({ length: 5 }, (_, index) => ({ label: `Tuần ${index + 1}`, income: 0, expense: 0 }));
  for (const row of rows) {
    if (row.deletedAt || vietnamDate(row.occurredAt).slice(0, 7) !== month) continue;
    const week = weeks[Math.min(4, Math.floor((Number(vietnamDate(row.occurredAt).slice(8, 10)) - 1) / 7))];
    if (!week) continue;
    if (row.kind === "expense") week.expense += row.amount;
    if (row.kind === "refund") week.expense -= row.amount;
    if (row.kind === "income") {
      if (row.refundOfTransactionId) week.expense -= row.amount;
      else week.income += row.amount;
    }
  }
  const maxWeekly = Math.max(1, ...weeks.flatMap((week) => [week.income, week.expense]));
  const maxSpending = Math.max(1, ...spending.map((item) => item.amount));
  const liveRows = rows.filter((row) => !row.deletedAt && vietnamDate(row.occurredAt).slice(0, 7) === month);
  const net = summary.income - summary.expense;

  return (
    <div className="ins-page">
      <PageHeader
        eyebrow={monthLabel}
        title="Thống kê tài chính"
        subtitle="Nhìn lại dòng tiền và xu hướng theo từng khoảng thời gian."
        actions={
          <nav className="ins-subnav" aria-label="Báo cáo chi tiết">
            <Button href="/insights/weekly" variant="secondary" size="sm" icon="calendar">
              Tổng kết tuần
            </Button>
            <Button href="/insights/balance" variant="secondary" size="sm" icon="trendUp">
              Quan sát số dư
            </Button>
          </nav>
        }
      />

      <FilterBar
        range={<span className="uk-range-pill">So sánh thu, chi, danh mục và số dư của bạn</span>}
        actions={
          <form className="ins-month-form" method="get">
            <Field id="ins-month" label="Tháng">
              <input type="month" name="month" defaultValue={month} />
            </Field>
            <Button type="submit" size="sm" icon="calendar">Xem thống kê</Button>
          </form>
        }
      />

      <section className="ins-kpis" aria-label="Tổng kết tháng">
        <KpiCard label="Tổng thu" value={money(summary.income)} helper="Trong tháng đã chọn" icon="transfer" tone="mint" delta="income" />
        <KpiCard label="Tổng chi" value={money(summary.expense)} helper="Đã trừ các khoản hoàn tiền" icon="receipt" tone="peach" delta="expense" />
        <KpiCard label="Chênh lệch" value={money(net)} helper={net >= 0 ? "Thu nhập cao hơn chi tiêu" : "Chi tiêu cao hơn thu nhập"} icon="chart" tone="blue" delta={net >= 0 ? "income" : "expense"} />
        <KpiCard label="Giao dịch" value={`${liveRows.length} khoản`} helper="Các giao dịch trong tháng" icon="list" tone="lilac" />
      </section>

      <div className="ins-content-grid">
        <PaperCard className="ins-chart-card" ariaLabel="Thu và chi theo tuần">
          <SectionHeading title="Thu và chi theo tuần" />
          {liveRows.length ? (
            <>
              <div className="ins-chart" role="img" aria-label={`Biểu đồ thu chi ${monthLabel}`}>
                {weeks.map((week) => (
                  <div className="ins-week" key={week.label}>
                    <div className="ins-week-bars">
                      <span className="ins-bar ins-income-bar" style={{ height: `${Math.max(week.income ? 7 : 2, (week.income / maxWeekly) * 100)}%` }} title={`${week.label}, thu ${money(week.income)}`} />
                      <span className="ins-bar ins-expense-bar" style={{ height: `${Math.max(week.expense ? 7 : 2, (week.expense / maxWeekly) * 100)}%` }} title={`${week.label}, chi ${money(week.expense)}`} />
                    </div>
                    <span className="ins-week-label">{week.label}</span>
                  </div>
                ))}
              </div>
              <div className="ins-chart-legend" aria-label="Chú giải">
                <span><i className="ins-legend-dot ins-income-dot" /> Thu nhập</span>
                <span><i className="ins-legend-dot ins-expense-dot" /> Chi tiêu</span>
              </div>
            </>
          ) : (
            <EmptyState icon="chart" title="Chưa có giao dịch trong tháng" description="Khi có giao dịch, biểu đồ thu chi theo tuần sẽ xuất hiện tại đây." />
          )}
        </PaperCard>

        <PaperCard className="ins-spending-card" ariaLabel="Chi tiêu theo danh mục">
          <SectionHeading title="Chi tiêu theo danh mục" />
          {spending.length ? (
            <div className="ins-spending-list">
              {spending.map((item, index) => {
                const label = categoryNames.get(item.id) ?? (item.id === "uncategorized" ? "Chưa phân loại" : "Danh mục khác");
                const tones = ["peach", "blue", "mint", "lilac"] as const;
                return (
                  <div className="ins-spending-row" key={item.id}>
                    <div className="ins-spending-head"><span>{label}</span><strong>{money(item.amount)}</strong></div>
                    <ProgressBar value={Math.max(0, item.amount)} max={maxSpending} label={`Chi tiêu ${label}`} tone={tones[index % tones.length]} />
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState icon="grid" title="Chưa có khoản chi" description="Khoản chi và hoàn tiền sẽ được nhóm theo danh mục tại đây." />
          )}
        </PaperCard>
      </div>

      <PaperCard className="ins-note-card">
        <div className="ins-note-mark" aria-hidden="true">✦</div>
        <div>
          <h2>Gợi ý từ PicKet</h2>
          <p>{net >= 0 ? `Bạn còn ${money(net)} sau khi trừ chi tiêu trong tháng này.` : `Chi tiêu đang cao hơn thu nhập ${money(Math.abs(net))} trong tháng này.`}</p>
        </div>
        <p className="ins-note-foot">Hoàn tiền được trừ khỏi chi tiêu. Chỉ tổng hợp các ví cùng tiền tệ {currency}.</p>
      </PaperCard>
    </div>
  );
}
