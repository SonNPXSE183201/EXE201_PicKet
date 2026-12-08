import { ApiError, type AdminAiUsage } from "@picket/api-client";
import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, formatAiUsd } from "../ai-settings-form";
import { saveAiBudgetAction } from "../payment-actions";
import { Banner, Button, Card, Field, Kpi, Progress, Table, formatNumber } from "../ui/paper";
import { AiSettingsCard } from "../views/ai-settings-card";
import { AI_LOG_PAGE_SIZE, type Query } from "../views/shared";
import { AdminDialog } from "./admin-dialog";
import { ForbiddenState } from "./admin-module";
import { SlidingTabs } from "./sliding-tabs";
import "../views/ai-cost.css";

const periods = [7, 30, 90].map(days => ({ key: String(days), label: `${days} ngày`, href: `/admin/ai?days=${days}` }));
const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", compactDisplay: "long", maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const budgetErrors: Record<string, string> = {
  stale: "Cấu hình vừa thay đổi. Kiểm tra ngân sách mới nhất rồi lưu lại.",
  forbidden: "Cần quyền quản lý AI và phiên đã xác thực MFA để đặt ngân sách.",
  unchanged: "Ngân sách vừa nhập giống mức hiện tại.",
  budget: "Nhập ngân sách từ 0 đến 100.000 USD với tối đa hai chữ số thập phân.",
  reason: "Lý do cần 5–500 ký tự.",
  revision: "Phiên bản cấu hình không hợp lệ. Tải lại trang rồi thử lại.",
};

function BudgetAlert({ budget, month }: AdminAiUsage) {
  if (budget.monthlyUsd === null) return null;
  const used = budget.usedPercent ?? 0;
  const projectedOver = month.projectedUsd > budget.monthlyUsd;
  if (used >= 100) return <Banner tone="danger" title="Chi phí đã chạm ngưỡng ngân sách" text={`Đã dùng ${percent.format(used)}% ngân sách tháng.`} />;
  if (projectedOver) return <Banner title="Dự kiến vượt ngân sách" text={`Ước tính cuối tháng ${formatAiUsd(month.projectedUsd)}, ngân sách ${formatAiUsd(budget.monthlyUsd)}.`} />;
  if (used >= 80) return <Banner title="Sắp hết ngân sách tháng" text={`Đã dùng ${percent.format(used)}% ngân sách tháng.`} />;
  return null;
}

function UsageCards({ usage }: { usage: AdminAiUsage }) {
  const { budget, month, period, days, daily, models } = usage;
  const peak = Math.max(0, ...daily.map(day => day.costUsd));
  return <>
    <BudgetAlert {...usage} />
    <div className="ai-cost-kpis">
      <Kpi icon="cash" label="Chi phí tháng này" value={formatAiUsd(month.costUsd)}
        note={budget.monthlyUsd !== null && `Ngân sách ${formatAiUsd(budget.monthlyUsd)}`}>
        {budget.monthlyUsd !== null && <Progress value={Math.min(100, budget.usedPercent ?? 0)} max={100} />}
      </Kpi>
      <Kpi icon="calendar" label="Dự kiến cuối tháng" value={formatAiUsd(month.projectedUsd)} />
      <Kpi icon="chart" label={`Chi phí ${days} ngày`} value={formatAiUsd(period.costUsd)}
        note={period.avgCostPerScanUsd === null ? "Chưa có chi phí trung bình mỗi lượt quét" : `Trung bình ${formatAiUsd(period.avgCostPerScanUsd)}/lượt quét`} />
      <Kpi icon="receipt" label="Lượt quét OCR" value={formatNumber(period.scans)} note={`${formatNumber(period.failed)} thất bại`} />
      <Kpi icon="bolt" label="Token vào / ra" value={`${compact.format(period.inputTokens)} / ${compact.format(period.outputTokens)}`} />
      <Kpi icon="sparkle" label="Học tài chính" value={`${formatNumber(period.learningRequests)} lượt`} note="Chưa ghi token, mỗi lượt vài trăm token" />
    </div>
    <Card title="Chi phí theo ngày" note={daily.length ? `Cao nhất ${formatAiUsd(peak)}/ngày` : "Chưa có dữ liệu trong kỳ này."}>
      {daily.length > 0 && <div className="ai-cost-scroll" tabIndex={0} role="region" aria-label="Chi phí từng ngày" style={{ "--days": daily.length } as React.CSSProperties}>
        <div className="ai-cost-plot">
          {daily.map(day => {
            const detail = `${day.day} · ${formatAiUsd(day.costUsd)} · ${formatNumber(day.scans)} lượt quét · ${formatNumber(day.inputTokens)} token vào / ${formatNumber(day.outputTokens)} token ra`;
            return <div key={day.day} className="ai-cost-day" title={detail} role="img" aria-label={detail}>
              <span style={{ height: `${peak ? 100 * day.costUsd / peak : 0}%` }} />
            </div>;
          })}
        </div>
        <div className="ai-cost-axis"><span>{daily[0].day}</span><span>{daily[daily.length - 1].day}</span></div>
      </div>}
    </Card>
    <Card title="Theo model">
      <div className="ai-cost-models"><Table rows={models} rowKey={row => row.model} caption="Chi phí và số lượt quét theo model Gemini" columns={[
        { key: "model", label: "Model" },
        { key: "scans", label: "Lượt quét", align: "right", render: row => formatNumber(row.scans) },
        { key: "inputTokens", label: "Token vào", align: "right", render: row => formatNumber(row.inputTokens) },
        { key: "outputTokens", label: "Token ra", align: "right", render: row => formatNumber(row.outputTokens) },
        { key: "prices", label: "Giá vào / ra mỗi 1M token", align: "right", render: row =>
          [row.inputPerMillion, row.outputPerMillion].map(price => typeof price === "number" ? formatAiUsd(price) : "—").join(" / ") },
        { key: "costUsd", label: "Chi phí", align: "right", render: row =>
          usage.unpricedModels?.includes(row.model) || !usage.pricesAvailable ? "Chưa có giá" : formatAiUsd(row.costUsd) },
      ]} /></div>
    </Card>
  </>;
}

function BudgetCard({ budget, revision, mfaVerified, query }: {
  budget: AdminAiUsage["budget"]; revision?: number; mfaVerified: boolean; query: Query;
}) {
  const error = query.budgetError && (budgetErrors[query.budgetError] ?? "Chưa lưu được ngân sách. Vui lòng thử lại.");
  const trigger = "Đặt ngân sách";
  return <Card title="Ngân sách tháng" actions={mfaVerified && revision !== undefined
    ? <AdminDialog key={`${revision}-${query.budgetError ?? ""}`} title={trigger} trigger={trigger} sheet defaultOpen={!!error}>
        <form action={saveAiBudgetAction} className="ai-cost-form">
          <input type="hidden" name="revision" value={revision} />
          {error && <p role="alert" className="av-error">{error}</p>}
          <Field label="Ngân sách (USD)"><input name="budgetUsd" type="number" min="0" max="100000" step="0.01"
            defaultValue={budget.monthlyUsd ?? ""} aria-describedby="ai-budget-hint" /></Field>
          <small id="ai-budget-hint">Để trống để tắt cảnh báo ngân sách.</small>
          <Field label="Lý do thay đổi"><textarea name="reason" minLength={5} maxLength={500} required /></Field>
          <SubmitButton className="ap-btn">Lưu ngân sách</SubmitButton>
        </form>
      </AdminDialog>
    : <Button disabled variant="secondary">{trigger}</Button>}>
    <strong>{budget.monthlyUsd === null ? "Chưa đặt" : `${formatAiUsd(budget.monthlyUsd)}/tháng`}</strong>
    {budget.usedPercent !== null && <p>Đã dùng {percent.format(budget.usedPercent)}% ngân sách.</p>}
    {query.budgetSaved === "1" && <p className="av-ok" role="status">Đã lưu ngân sách tháng.</p>}
    {error && <p className="av-error" role="alert">{error}</p>}
  </Card>;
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
  return <div className="ai-cost">
    <header className="ai-cost-head"><h2>Chi phí sử dụng Gemini</h2>
      <SlidingTabs tabs={periods} activeKey={String(days)} label="Kỳ thống kê chi phí" />
    </header>
    {usage ? <UsageCards usage={usage} /> : <Banner tone="danger" title="Chưa tải được dữ liệu chi phí" text="Tải lại trang để xem chi phí và ngân sách." />}
    <div className="ai-cost-settings">
      {usage && <BudgetCard budget={usage.budget} revision={settings?.settings.revision} mfaVerified={mfaVerified} query={query} />}
      {settings ? <AiSettingsCard aiSettings={settings} query={query} mfaVerified={mfaVerified} />
        : <Banner tone="danger" title="Chưa tải được cấu hình Gemini" text="Tải lại trang để xem khoá, model và lịch sử thay đổi." />}
    </div>
    <footer className="ai-cost-foot">
      <p>Ước tính = token PicKet ghi lại × <a href={usage?.pricingUrl || AI_PRICING_URL} target="_blank" rel="noreferrer">bảng giá Google hiện tại</a> (USD).
        {" "}Hoá đơn thật: <a href="https://aistudio.google.com/usage" target="_blank" rel="noreferrer">Google AI Studio</a> / <a href="https://console.cloud.google.com/billing" target="_blank" rel="noreferrer">Cloud Billing</a>.</p>
      {usage?.pricesAvailable === false && <p>Tạm thời chưa lấy được bảng giá Google.</p>}
      {!!usage?.unpricedModels?.length && <p>Các model chưa có giá: {usage.unpricedModels.join(", ")}.</p>}
    </footer>
  </div>;
}
