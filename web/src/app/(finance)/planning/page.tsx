import Image from "next/image";
import Link from "next/link";
import { formatVnd } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { shiftMonth } from "@/core/finance/load-window";
import { vietnamDate } from "@/core/finance/overview";
import {
  Badge,
  Button,
  EmptyState,
  IconTile,
  Notice,
  PageHeader,
  PaperCard,
  ProgressBar,
  SectionHeading,
  type KitTone,
} from "@/core/ui/kit";
import { Icon } from "@/core/ui/workspace-icon";

import {
  PlanningCloseMonthCard,
  PlanningMethodCard,
  PlanningTransferCard,
} from "./planning-client";
import { BUDGET_METHOD_META } from "./planning-helpers";
import "./planning.css";

const PLAN_ART: ReadonlyArray<{ src: string; tone: KitTone }> = [
  { src: "/paper/receipt-envelope-v1.png", tone: "lilac" },
  { src: "/paper/save-jar-v1.webp", tone: "blue" },
  { src: "/paper/money-bloom-scene-v1.webp", tone: "mint" },
  { src: "/paper/month-close-scene-v1.webp", tone: "peach" },
];

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; error?: string; done?: string }>;
}) {
  const { api, accessToken } = await requireApiSession();
  const query = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "")
    ? query.month!
    : vietnamDate(new Date().toISOString()).slice(0, 7);
  const [planning, { budgets }] = await Promise.all([
    api.getPlanning(accessToken, month),
    api.listBudgets(accessToken),
  ]);

  const options = budgets.filter((b) => !b.deletedAt && b.active);
  const periodMap = new Map(planning.periods.map((p) => [p.budgetId, p]));
  const periodLimits: Record<string, number> = {};
  for (const budget of options) {
    periodLimits[budget.id] = periodMap.get(budget.id)?.limit ?? budget.defaultLimit;
  }
  const totalLimit = options.reduce((sum, b) => sum + (periodLimits[b.id] ?? 0), 0);

  const monthLabel = `Tháng ${Number(month.slice(5))} · ${month.slice(0, 4)}`;
  const methodMeta = BUDGET_METHOD_META[planning.method] ?? BUDGET_METHOD_META.simple;

  return (
    <div className="pln-page">
      <PageHeader
        eyebrow="Mục tiêu & kế hoạch tháng"
        title="Kế hoạch tài chính"
        subtitle="Chọn cách lập ngân sách, điều chuyển hạn mức giữa các túi và quản lý từng tháng."
        actions={
          <div className="pln-month-nav">
            <div className="pln-month-pill" aria-label="Chuyển tháng">
              <Link href={`/planning?month=${shiftMonth(month, -1)}`} aria-label="Tháng trước">
                <Icon name="arrowLeft" />
              </Link>
              <span>{monthLabel}</span>
              <Link href={`/planning?month=${shiftMonth(month, 1)}`} aria-label="Tháng sau">
                <Icon name="arrowRight" />
              </Link>
            </div>
            <form className="pln-month-jump" action="/planning" method="get">
              <label className="sr-only" htmlFor="pln-month-input">
                Chọn tháng
              </label>
              <input
                id="pln-month-input"
                type="month"
                name="month"
                defaultValue={month}
              />
              <Button type="submit" variant="secondary" size="sm">
                Xem tháng
              </Button>
            </form>
          </div>
        }
      />

      {query.error ? (
        <Notice tone="danger" title="Chưa lưu được">
          {query.error === "confirmation"
            ? 'Xác nhận không hợp lệ. Vui lòng nhập chính xác "CLOSE" để chốt tháng.'
            : "Kiểm tra hạn mức, trạng thái tháng đã đóng và thử lại."}
        </Notice>
      ) : null}

      {query.done ? (
        <Notice tone="success" title="Thành công">
          Đã lưu kế hoạch cho {monthLabel.toLowerCase()}.
        </Notice>
      ) : null}

      <PaperCard className="pln-hero" serrated ariaLabel="Tổng quan kế hoạch tháng">
        <div className="pln-hero-left">
          <IconTile icon="calendar" tone="mint" />
          <div className="pln-hero-copy">
            <h2>{options.length} túi ngân sách đang mở</h2>
            <p>
              Tổng hạn mức {monthLabel.toLowerCase()}: {formatVnd(totalLimit)}
            </p>
          </div>
        </div>
        <div className="pln-hero-right">
          <Badge status="neutral">Phương pháp: {methodMeta.label}</Badge>
          <Badge status={planning.close ? "success" : "warning"}>
            {planning.close ? "Đã chốt tháng" : "Đang mở"}
          </Badge>
          <Button href="/budgets#new-budget" icon="plus" size="sm">
            Tạo túi ngân sách
          </Button>
        </div>
      </PaperCard>

      <section className="pln-limits-section" aria-label="Hạn mức trong tháng">
        <SectionHeading
          title={`Hạn mức trong ${monthLabel.toLowerCase()}`}
          href="/budgets"
          actionLabel="Mở túi ngân sách"
        />

        {options.length === 0 ? (
          <PaperCard>
            <EmptyState
              icon="wallet"
              title="Chưa có túi ngân sách nào đang bật"
              description="Tạo túi ngân sách để phân bổ hạn mức từng tháng và theo dõi tiến độ chi tiêu."
              action={
                <Button href="/budgets#new-budget" icon="plus">
                  Tạo ngân sách
                </Button>
              }
            />
          </PaperCard>
        ) : (
          <div className="pln-plan-list">
            {options.map((budget, index) => {
              const period = periodMap.get(budget.id);
              const limit = period?.limit ?? budget.defaultLimit;
              const carried = period?.carriedAmount ?? 0;
              const share =
                totalLimit > 0 ? Math.round((limit / totalLimit) * 100) : 0;
              const art = PLAN_ART[index % PLAN_ART.length];

              return (
                <PaperCard className="pln-plan-row" key={budget.id}>
                  <div className={`pln-plan-art is-${art.tone}`}>
                    <Image src={art.src} alt="" width={44} height={44} />
                  </div>

                  <div className="pln-plan-info">
                    <h3>{budget.name}</h3>
                    <p>
                      Mặc định {formatVnd(budget.defaultLimit)}
                      {carried !== 0
                        ? ` · Chuyển kỳ ${carried > 0 ? "+" : ""}${formatVnd(carried)}`
                        : ""}
                    </p>
                  </div>

                  <div className="pln-plan-progress">
                    <div className="pln-plan-progress-top">
                      <strong>{formatVnd(limit)}</strong>
                      <span>Cảnh báo từ {budget.alertPercent}%</span>
                    </div>
                    <ProgressBar
                      value={share}
                      max={100}
                      label={`Tỷ trọng hạn mức ${budget.name}`}
                      tone={art.tone}
                    />
                    <span className="pln-plan-share">
                      Chiếm {share}% tổng kế hoạch tháng
                    </span>
                  </div>
                </PaperCard>
              );
            })}
          </div>
        )}
      </section>

      <div className="pln-controls-grid">
        <PlanningMethodCard month={month} currentMethod={planning.method} />
        <PlanningTransferCard
          month={month}
          options={options}
          periodLimits={periodLimits}
          closed={Boolean(planning.close)}
        />
        <PlanningCloseMonthCard month={month} closeInfo={planning.close} />
      </div>
    </div>
  );
}
