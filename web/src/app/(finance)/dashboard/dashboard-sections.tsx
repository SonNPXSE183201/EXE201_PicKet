import { Badge, Button, EmptyState, IconTile, ProgressBar, SectionHeading, type KitTone } from "@/core/ui/kit";
import { DashboardMoney } from "./dashboard-money";
import type { DailyFlowPoint } from "./dashboard-data";

export function DailyCashflowChart({
  points,
  today,
  formatMoney,
}: {
  points: readonly DailyFlowPoint[];
  today?: string;
  formatMoney: (amount: number) => string;
}) {
  const peak = Math.max(0, ...points.map((point) => point.amount));
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) {
    return (
      <figure className="dsh-flow-chart is-empty" aria-label="Tháng chưa bắt đầu">
        <p className="dsh-flow-empty-note">
          Dòng tiền mỗi ngày sẽ xuất hiện khi tháng này bắt đầu.
        </p>
      </figure>
    );
  }

  const lastLabel = today && last.date === today ? "Hôm nay" : last.label;

  return (
    <figure
      className={`dsh-flow-chart${peak === 0 ? " is-zero-month" : ""}`}
      aria-label="Tổng thu chi theo ngày trong tháng"
    >
      <div className="dsh-flow-bars" aria-hidden="true">
        {points.map((point, index) => {
          const isZero = point.amount === 0 || peak === 0;
          const isLatest = index === points.length - 1;
          const height = isZero
            ? 10
            : Math.max(20, Math.round((point.amount / peak) * 100));
          return (
            <span
              key={point.date}
              className={`dsh-flow-bar${isZero ? " is-stub" : ""}${isLatest ? " is-latest" : ""}`}
              style={{ height: `${height}%` }}
              title={`${point.label}: ${formatMoney(point.amount)}`}
            />
          );
        })}
      </div>
      <figcaption className="dsh-flow-meta">
        <span>{first.label}</span>
        <span>{peak === 0 ? "Chưa có thu chi trong tháng" : "Dòng tiền mỗi ngày"}</span>
        <span>{lastLabel}</span>
      </figcaption>
      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.date}>
            {point.label}: <DashboardMoney value={formatMoney(point.amount)} />
          </li>
        ))}
      </ul>
    </figure>
  );
}

export type DashboardBudget = {
  id: string;
  name: string;
  spent: number;
  limit: number;
  currencyCode: string;
};

const tones: KitTone[] = ["peach", "blue", "lilac", "mint"];

export function DashboardBudgets({
  budgets,
  formatMoney,
}: {
  budgets: readonly DashboardBudget[];
  formatMoney: (amount: number, currency: string) => string;
}) {
  return (
    <div className="dsh-budget-card uk-card">
      <SectionHeading title="Túi ngân sách" href="/budgets" actionLabel="Quản lý" />
      {budgets.length ? (
        <div className="dsh-budget-list">
          {budgets.map((budget, index) => {
            const tone = tones[index % tones.length];
            const over = budget.spent > budget.limit;
            return (
              <div className={`dsh-budget-row${over ? " dsh-budget-over" : ""}`} key={budget.id}>
                <div className="dsh-budget-row-head">
                  <span className="dsh-budget-name">
                    <IconTile icon="grid" tone={tone} />
                    <span>{budget.name}</span>
                  </span>
                  <span className="dsh-budget-amount">
                    <DashboardMoney value={formatMoney(budget.spent, budget.currencyCode)} />
                  </span>
                </div>
                <ProgressBar
                  value={Math.max(0, budget.spent)}
                  max={budget.limit}
                  label={`Đã dùng ngân sách ${budget.name}`}
                  tone={tone}
                />
                <div className="dsh-budget-caption">
                  <span>Dự kiến {formatMoney(budget.limit, budget.currencyCode)}</span>
                  {over ? <Badge status="danger">Vượt hạn mức</Badge> : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="dsh-budget-empty">
          <EmptyState
            icon="wallet"
            title="Chưa có túi ngân sách"
            description="Tạo hạn mức cho danh mục để theo dõi chi tiêu trong tháng."
            action={<Button href="/budgets" variant="secondary" size="sm">Tạo ngân sách</Button>}
          />
        </div>
      )}
    </div>
  );
}

export function DashboardRecentHeading() {
  return <SectionHeading title="Giao dịch gần đây" href="/transactions" />;
}

export function DashboardEmptyTransactions() {
  return (
    <EmptyState
      icon="receipt"
      title="Chưa có giao dịch phù hợp"
      description="Ghi một khoản thu hoặc chi để bắt đầu theo dõi tài chính."
      action={<Button href="/transactions#new" icon="plus">Thêm giao dịch</Button>}
    />
  );
}
