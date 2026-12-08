import { ApiError, type AdminAiUsage } from "@picket/api-client";
import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, formatAiUsd, formatTokens } from "../ai-settings-form";
import { saveAiBudgetAction } from "../payment-actions";
import { AdminIcon } from "../ui/admin-icon";
import { AdminPager } from "../ui/admin-pager";
import { Banner, Card, Chip, Field, Kpi, Progress, Table, formatNumber } from "../ui/paper";
import { AiSettingsCard } from "../views/ai-settings-card";
import { AI_LOG_PAGE_SIZE, type Query } from "../views/shared";
import { AdminDialog } from "./admin-dialog";
import { AiCostChart } from "./ai-cost-chart";
import { BudgetInput } from "./budget-input";
import { ForbiddenState } from "./admin-module";
import { SlidingTabs } from "./sliding-tabs";
import "./modules.css";
import "../views/ai-cost.css";

const PERIODS = [7, 30, 90] as const;
const MODEL_PAGE_SIZE = 5;
const percent = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const budgetErrors: Record<string, string> = {
  stale: "Cấu hình vừa thay đổi. Kiểm tra ngân sách mới nhất rồi lưu lại.",
  forbidden: "Cần quyền quản lý AI và phiên đã xác thực MFA để đặt ngân sách.",
  unchanged: "Ngân sách vừa nhập giống mức hiện tại.",
  budget: "Ngân sách phải là số lớn hơn 0 và tối đa 100.000 USD, nhiều nhất hai chữ số thập phân.",
  reason: "Lý do cần 5–500 ký tự.",
  revision: "Phiên bản cấu hình không hợp lệ. Tải lại trang rồi thử lại.",
};

function BudgetAlert({ budget, month }: AdminAiUsage) {
  if (budget.monthlyUsd === null) return null;
  const used = budget.usedPercent ?? 0;
  if (used >= 100) return <Banner tone="danger" icon="alert" title="Chi phí đã chạm ngưỡng ngân sách" text={`Đã dùng ${percent.format(used)}% ngân sách tháng (${formatAiUsd(month.costUsd)} / ${formatAiUsd(budget.monthlyUsd)}).`} />;
  if (month.projectedUsd > budget.monthlyUsd) return <Banner icon="alert" title="Dự kiến vượt ngân sách" text={`Ước tính cuối tháng ${formatAiUsd(month.projectedUsd)}, ngân sách ${formatAiUsd(budget.monthlyUsd)}.`} />;
  if (used >= 80) return <Banner icon="alert" title="Sắp hết ngân sách tháng" text={`Đã dùng ${percent.format(used)}% ngân sách tháng.`} />;
  return null;
}

function Kpis({ usage }: { usage: AdminAiUsage }) {
  const { budget, month, period, days } = usage;
  return (
    <section className="am-kpis ai-kpis" aria-label={`Chi phí Gemini ${days} ngày`}>
      <Kpi icon="cash" tone="mint" label="Chi phí tháng này" value={formatAiUsd(month.costUsd)}
        note={budget.monthlyUsd === null ? "Chưa đặt ngân sách" : `${percent.format(budget.usedPercent ?? 0)}% ngân sách ${formatAiUsd(budget.monthlyUsd)}`}>
        {budget.monthlyUsd !== null && <Progress value={Math.min(100, budget.usedPercent ?? 0)} max={100}
          color={(budget.usedPercent ?? 0) >= 100 ? "var(--ap-coral, #e5484d)" : undefined} />}
      </Kpi>
      <Kpi icon="calendar" tone="lilac" label="Dự kiến cuối tháng" value={formatAiUsd(month.projectedUsd)} note="Theo tốc độ từ đầu tháng" />
      <Kpi icon="chart" tone="blue" label={`Chi phí ${days} ngày`} value={formatAiUsd(period.costUsd)}
        note={period.avgCostPerScanUsd === null ? "Chưa có lượt quét" : `${formatAiUsd(period.avgCostPerScanUsd)} mỗi lượt quét`} />
      <Kpi icon="receipt" tone="cream" label="Lượt gọi Gemini" value={formatNumber(period.scans)}
        note={`${formatNumber(period.failed)} lỗi · ${formatNumber(period.learningRequests)} lượt Học tài chính`} />
      <Kpi icon="bolt" tone="coral" label="Token vào / ra" value={`${formatTokens(period.inputTokens)} / ${formatTokens(period.outputTokens)}`}
        note={`${days} ngày, chỉ tính OCR hoá đơn`} />
    </section>
  );
}

function ModelsCard({ usage, query }: { usage: AdminAiUsage; query: Query }) {
  const total = usage.models.length;
  const pages = Math.max(1, Math.ceil(total / MODEL_PAGE_SIZE));
  const page = Math.min(/^\d{1,4}$/.test(query.modelPage ?? "") ? Number(query.modelPage) : 0, pages - 1);
  const rows = usage.models.slice(page * MODEL_PAGE_SIZE, (page + 1) * MODEL_PAGE_SIZE);
  const priced = (model: string) => usage.pricesAvailable && !usage.unpricedModels?.includes(model);
  return (
    <Card receipt eyebrow="Tổng hợp" title="Theo model" note={`${usage.days} ngày gần nhất`}>
      {total ? <>
        <div className="ai-cost-models">
          <Table rows={rows} rowKey={(row) => row.model} caption="Chi phí và lượt quét theo model Gemini" columns={[
            { key: "model", label: "Model", render: (row) => <code className="ai-model-id">{row.model}</code> },
            { key: "scans", label: "Lượt quét", align: "right", render: (row) => formatNumber(row.scans) },
            { key: "tokens", label: "Token vào / ra", align: "right", render: (row) => `${formatTokens(row.inputTokens)} / ${formatTokens(row.outputTokens)}` },
            { key: "prices", label: "Giá / 1M token", align: "right", render: (row) =>
              typeof row.inputPerMillion === "number" && typeof row.outputPerMillion === "number"
                ? `${formatAiUsd(row.inputPerMillion)} / ${formatAiUsd(row.outputPerMillion)}` : "—" },
            { key: "costUsd", label: "Chi phí", align: "right", render: (row) => priced(row.model) ? <b>{formatAiUsd(row.costUsd)}</b> : "Chưa có giá" },
          ]} />
        </div>
        <AdminPager base="/admin/ai" query={query} page={page} total={total} pageSize={MODEL_PAGE_SIZE} pageParam="modelPage" clear={["budgetSaved", "budgetError", "aiSaved", "aiError"]} />
      </> : <p className="ap-card-note">Chưa có lượt quét nào trong {usage.days} ngày gần nhất.</p>}
    </Card>
  );
}

function BudgetCard({ usage, revision, mfaVerified, query }: { usage: AdminAiUsage; revision?: number; mfaVerified: boolean; query: Query }) {
  const { budget, month } = usage;
  const error = query.budgetError ? budgetErrors[query.budgetError] ?? "Chưa lưu được ngân sách. Vui lòng thử lại." : undefined;
  const used = budget.usedPercent ?? 0;
  const tone = budget.monthlyUsd === null ? "outline" : used >= 100 ? "danger" : used >= 80 || month.projectedUsd > budget.monthlyUsd ? "warning" : "success";
  const status = budget.monthlyUsd === null ? "Chưa đặt" : used >= 100 ? "Đã vượt" : month.projectedUsd > budget.monthlyUsd ? "Dự kiến vượt" : used >= 80 ? "Sắp hết" : "Trong ngân sách";
  const canEdit = mfaVerified && revision !== undefined;
  return (
    <Card receipt eyebrow="Cảnh báo chi phí" title="Ngân sách tháng" actions={<Chip tone={tone}>{status}</Chip>}>
      <div className="ai-budget">
        <p className="ai-budget-value">{budget.monthlyUsd === null ? "—" : formatAiUsd(budget.monthlyUsd)}<small>/ tháng</small></p>
        {budget.monthlyUsd !== null && <Progress value={Math.min(100, used)} max={100} color={used >= 100 ? "var(--ap-coral, #e5484d)" : undefined} />}
        <dl className="am-dl">
          <div><dt>Đã dùng tháng này</dt><dd>{formatAiUsd(month.costUsd)}{budget.monthlyUsd !== null && ` · ${percent.format(used)}%`}</dd></div>
          <div><dt>Dự kiến cuối tháng</dt><dd>{formatAiUsd(month.projectedUsd)}</dd></div>
          {budget.monthlyUsd !== null && <div><dt>Còn lại</dt><dd>{formatAiUsd(Math.max(0, budget.monthlyUsd - month.costUsd))}</dd></div>}
        </dl>
        {query.budgetSaved === "1" && <p className="av-ok" role="status">Đã lưu ngân sách tháng.</p>}
        {error && <p className="av-error" role="alert">{error}</p>}
        {canEdit ? (
          <AdminDialog key={`${revision}-${query.budgetError ?? ""}`} title="Đặt ngân sách tháng" sheet defaultOpen={!!error}
            trigger={<><span className="ai-action-icon"><AdminIcon name="budget" size={18} /></span><span className="ai-action-text"><b>{budget.monthlyUsd === null ? "Đặt ngân sách" : "Đổi ngân sách"}</b><small>Cảnh báo khi dùng 80% hoặc dự kiến vượt</small></span></>} triggerClassName="ai-action is-primary is-block">
            <form action={saveAiBudgetAction} className="ai-cost-form" autoComplete="off">
              <input type="hidden" name="revision" value={revision} />
              {error && <p role="alert" className="av-error">{error}</p>}
              <Field label="Ngân sách (USD / tháng)"><BudgetInput defaultValue={budget.monthlyUsd} /></Field>
              <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: giới hạn chi phí OCR tháng 12" /></Field>
              <p className="ap-card-note" id="ai-budget-hint">Chỉ để cảnh báo, không chặn lệnh gọi Gemini. Trang này cảnh báo khi dùng 80% hoặc dự kiến vượt; bot Telegram của chủ dự án nhắn khi chạm 80% và 100% (mỗi mức một lần trong tháng).</p>
              <SubmitButton className="ap-btn is-block">Lưu ngân sách</SubmitButton>
            </form>
          </AdminDialog>
        ) : <p className="ap-card-note">{mfaVerified ? "Chưa tải được phiên bản cấu hình." : "Xác minh MFA để đặt ngân sách."}</p>}
      </div>
    </Card>
  );
}

function forbidden(result: PromiseSettledResult<unknown>) {
  return result.status === "rejected" && result.reason instanceof ApiError && result.reason.status === 403;
}

export async function AiAdmin({ query }: { query: Query }) {
  const { api, accessToken, mfaVerified } = await requireApiSession("admin");
  const days = query.days === "7" ? 7 : query.days === "90" ? 90 : 30;
  const historyPage = /^\d{1,5}$/.test(query.ailog ?? "") ? Number(query.ailog) : 0;
  const [usageResult, settingsResult] = await Promise.allSettled([
    api.adminAiUsage(accessToken, { days }),
    api.adminAiSettings(accessToken, { historyPage, pageSize: AI_LOG_PAGE_SIZE }),
  ]);
  if (forbidden(usageResult) && forbidden(settingsResult)) return <ForbiddenState title="AI & chi phí Gemini" />;
  const usage = usageResult.status === "fulfilled" ? usageResult.value : undefined;
  const settings = settingsResult.status === "fulfilled" ? settingsResult.value : undefined;
  const pricingUrl = usage?.pricingUrl || AI_PRICING_URL;

  return (
    <>
      <p className="ap-card-note am-lead">
        Chi phí Gemini <strong>ước tính</strong> theo USD (ngày giờ Việt Nam) = token PicKet ghi lại × bảng giá Google hiện tại. Hoá đơn thật xem ở
        {" "}<a className="am-link" href="https://aistudio.google.com/usage" target="_blank" rel="noreferrer">Google AI Studio</a> hoặc
        {" "}<a className="am-link" href="https://console.cloud.google.com/billing" target="_blank" rel="noreferrer">Cloud Billing</a>.
      </p>

      <div className="ap-filter fin-toolbar">
        <SlidingTabs label="Kỳ thống kê chi phí" activeKey={String(days)}
          tabs={PERIODS.map((d) => ({ key: String(d), label: `${d} ngày`, href: `/admin/ai?days=${d}` }))} />
        <a className="ap-btn is-secondary" href={pricingUrl} target="_blank" rel="noreferrer"><AdminIcon name="arrow-up-right" size={16} />Bảng giá Google</a>
      </div>

      {usage ? <>
        <BudgetAlert {...usage} />
        <Kpis usage={usage} />
        {usage.pricesAvailable === false && <Banner icon="alert" title="Tạm thời chưa lấy được bảng giá Google" text="Token vẫn được đếm; chi phí sẽ hiện lại khi lấy được giá." />}
        {!!usage.unpricedModels?.length && <Banner icon="alert" title={`Model chưa có giá: ${usage.unpricedModels.join(", ")}`} text="Token của các model này không được cộng vào chi phí." />}
        <Card receipt eyebrow={`Từng ngày · ${days} ngày gần nhất`} title="Biểu đồ chi phí">
          {usage.daily.some((d) => d.costUsd > 0 || d.scans > 0)
            ? <AiCostChart daily={usage.daily} />
            : <p className="ap-card-note">Chưa có lượt gọi Gemini trong khoảng thời gian này.</p>}
        </Card>
        <div className="ai-cost-row">
          <ModelsCard usage={usage} query={query} />
          <BudgetCard usage={usage} revision={settings?.settings.revision} mfaVerified={mfaVerified} query={query} />
        </div>
      </> : <Banner tone="danger" icon="alert" title="Chưa tải được dữ liệu chi phí" text="Tải lại trang để xem chi phí và ngân sách. Cấu hình khoá bên dưới vẫn dùng được." />}

      {settings ? <AiSettingsCard aiSettings={settings} query={query} mfaVerified={mfaVerified} />
        : <Banner tone="danger" icon="alert" title="Chưa tải được cấu hình Gemini" text="Tải lại trang để xem khoá, model và lịch sử thay đổi." />}
    </>
  );
}
