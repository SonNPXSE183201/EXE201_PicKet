import { ApiError, type AdminAiUsage } from "@picket/api-client";
import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import { AI_PRICING_URL, formatAiUsd, formatTokens, formatVnd } from "../ai-settings-form";
import { saveAiSpendCapAction } from "../payment-actions";
import { AdminIcon } from "../ui/admin-icon";
import { AdminPager } from "../ui/admin-pager";
import { Banner, Card, Chip, Field, Kpi, Progress, Table, formatNumber } from "../ui/paper";
import { AiSettingsCard } from "../views/ai-settings-card";
import { AI_LOG_PAGE_SIZE, type Query } from "../views/shared";
import { AdminDialog } from "./admin-dialog";
import { AiCostChart } from "./ai-cost-chart";
import { VndInput } from "./budget-input";
import { ForbiddenState } from "./admin-module";
import { SlidingTabs } from "./sliding-tabs";
import "./modules.css";
import "../views/ai-cost.css";

const PERIODS = [7, 30, 90] as const;
const MODEL_PAGE_SIZE = 5;
const percent = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const capErrors: Record<string, string> = {
  stale: "Cấu hình vừa thay đổi. Kiểm tra giới hạn mới nhất rồi lưu lại.",
  forbidden: "Cần quyền quản lý AI và phiên đã xác thực MFA để lưu giới hạn.",
  unchanged: "Giới hạn vừa nhập giống mức hiện tại.",
  cap: "Giới hạn phải là số đồng lớn hơn 0, tối đa 1.000.000.000 ₫.",
  reason: "Lý do cần 5–500 ký tự.",
  revision: "Phiên bản cấu hình không hợp lệ. Tải lại trang rồi thử lại.",
};
const AI_STUDIO_SPEND_URL = "https://aistudio.google.com/spend";
const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

function SpendAlert({ spendCap }: AdminAiUsage) {
  const { capVnd, google, usedPercent } = spendCap;
  if (capVnd === null || usedPercent === null || google?.currency !== "VND") return null;
  const text = `Google đã tính ${formatVnd(google.costAmount)} / ${formatVnd(capVnd)} (${percent.format(usedPercent)}%) trong tháng này.`;
  if (usedPercent >= 100) return <Banner tone="danger" icon="alert" title="Chi phí Gemini đã chạm giới hạn" text={text} />;
  if (usedPercent >= 80) return <Banner icon="alert" title="Chi phí Gemini sắp chạm giới hạn" text={text} />;
  return null;
}

function Kpis({ usage }: { usage: AdminAiUsage }) {
  const { month, period, days } = usage;
  return (
    <section className="am-kpis ai-kpis" aria-label={`Chi phí Gemini ${days} ngày`}>
      <Kpi icon="cash" tone="mint" label="Chi phí tháng này" value={formatAiUsd(month.costUsd)} note="Ước tính theo token × giá USD" />
      <Kpi icon="calendar" tone="lilac" label="Dự kiến cuối tháng" value={formatAiUsd(month.projectedUsd)} note="Theo tốc độ từ đầu tháng" />
      <Kpi icon="chart" tone="blue" label={`Chi phí ${days} ngày`} value={formatAiUsd(period.costUsd)}
        note={period.avgCostPerScanUsd === null ? "Chưa có lượt quét" : `${formatAiUsd(period.avgCostPerScanUsd)} mỗi lượt quét`} />
      <Kpi icon="receipt" tone="cream" label="Tổng lượt gọi Gemini" value={formatNumber(period.requests)}
        note={`${formatNumber(period.errors)} lỗi · ${formatNumber(period.scans)} lượt quét · ${formatNumber(period.learningRequests)} Học tài chính`} />
      <Kpi icon="bolt" tone="coral" label="Token vào / ra" value={`${formatTokens(period.inputTokens)} / ${formatTokens(period.outputTokens)}`}
        note={period.syncedRequests ? `Gồm ${formatNumber(period.syncedRequests)} lượt đồng bộ từ Google` : `${days} ngày, OCR hoá đơn`} />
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
            { key: "requests", label: "Lượt gọi", align: "right", render: (row) => formatNumber(row.requests) },
            { key: "tokens", label: "Token vào / ra", align: "right", render: (row) => `${formatTokens(row.inputTokens)} / ${formatTokens(row.outputTokens)}` },
            { key: "prices", label: "Giá / 1M token", align: "right", render: (row) =>
              typeof row.inputPerMillion === "number" && typeof row.outputPerMillion === "number"
                ? `${formatAiUsd(row.inputPerMillion)} / ${formatAiUsd(row.outputPerMillion)}` : "—" },
            { key: "costUsd", label: "Chi phí", align: "right", render: (row) => priced(row.model) ? <b>{formatAiUsd(row.costUsd)}</b> : "Chưa có giá" },
          ]} />
        </div>
        <AdminPager base="/admin/ai" query={query} page={page} total={total} pageSize={MODEL_PAGE_SIZE} pageParam="modelPage" clear={["capSaved", "capError", "aiSaved", "aiError"]} />
      </> : <p className="ap-card-note">Chưa có lượt quét nào trong {usage.days} ngày gần nhất.</p>}
    </Card>
  );
}

function SpendCapCard({ usage, revision, mfaVerified, query }: { usage: AdminAiUsage; revision?: number; mfaVerified: boolean; query: Query }) {
  const { capVnd, google, usedPercent } = usage.spendCap;
  const usedVnd = google?.currency === "VND" ? google.costAmount : null;
  const error = query.capError ? capErrors[query.capError] ?? "Chưa lưu được giới hạn. Vui lòng thử lại." : undefined;
  const used = usedPercent ?? 0;
  const tone = capVnd === null ? "outline" : used >= 100 ? "danger" : used >= 80 ? "warning" : "success";
  const status = capVnd === null ? "Chưa nhập" : usedVnd === null ? "Chờ Google báo" : used >= 100 ? "Chạm giới hạn" : used >= 80 ? "Sắp chạm" : "Còn dư";
  const canEdit = mfaVerified && revision !== undefined;
  return (
    <Card receipt eyebrow="Ngân sách tháng · Google Cloud" title="Giới hạn chi phí API" actions={<Chip tone={tone}>{status}</Chip>}>
      <div className="ai-budget">
        <p className="ai-budget-value">{capVnd === null ? "—" : formatVnd(capVnd)}<small>/ tháng</small></p>
        {capVnd !== null && usedVnd !== null && <Progress value={Math.min(100, used)} max={100} color={used >= 100 ? "var(--ap-coral, #e5484d)" : undefined} />}
        <dl className="am-dl">
          <div><dt>Google tính tháng này</dt><dd>{google ? (usedVnd !== null ? formatVnd(usedVnd) : `${google.costAmount} ${google.currency}`) : "—"}{capVnd !== null && usedVnd !== null && ` · ${percent.format(used)}%`}</dd></div>
          {capVnd !== null && usedVnd !== null && <div><dt>Còn lại</dt><dd>{formatVnd(Math.max(0, capVnd - usedVnd))}</dd></div>}
          <div><dt>Cập nhật</dt><dd>{google ? dateTime.format(new Date(google.reportedAt)) : "Chưa nhận số từ Cloud Billing"}</dd></div>
        </dl>
        <p className="ap-card-note">Số đã dùng là chi phí thật Cloud Billing báo về (thường trễ vài giờ). Bot Telegram nhắn khi chạm 50%, 80% và 100%.
          Muốn Google tự chặn thì đặt cùng mức ở{" "}<a className="am-link" href={AI_STUDIO_SPEND_URL} target="_blank" rel="noreferrer">AI Studio › Spend</a>.</p>
        {query.capSaved === "1" && <p className="av-ok" role="status">Đã lưu giới hạn chi phí.</p>}
        {error && <p className="av-error" role="alert">{error}</p>}
        {canEdit ? (
          <AdminDialog key={`${revision}-${query.capError ?? ""}`} title="Giới hạn chi phí trên Google Cloud" sheet defaultOpen={!!error}
            trigger={<><span className="ai-action-icon"><AdminIcon name="spend-cap" size={18} /></span><span className="ai-action-text"><b>{capVnd === null ? "Nhập giới hạn" : "Đổi giới hạn"}</b><small>Báo Telegram ở 50%, 80%, 100%</small></span></>} triggerClassName="ai-action is-primary is-block">
            <form action={saveAiSpendCapAction} className="ai-cost-form" autoComplete="off">
              <input type="hidden" name="revision" value={revision} />
              {error && <p role="alert" className="av-error">{error}</p>}
              <Field label="Giới hạn (VND / tháng)"><VndInput name="spendCapVnd" defaultValue={capVnd} placeholder="Ví dụ 150.000 · để trống để xoá" /></Field>
              <Field label="Lý do thay đổi"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: ngân sách Gemini tháng 12" /></Field>
              <p className="ap-card-note">Chỉ để cảnh báo: trang này cảnh báo khi dùng 80%, bot Telegram của chủ dự án nhắn khi chạm 50%, 80% và 100% (mỗi mức một lần trong tháng). Google chỉ chặn theo giới hạn đặt trong AI Studio, nên nên nhập cùng mức.</p>
              <SubmitButton className="ap-btn is-block">Lưu giới hạn</SubmitButton>
            </form>
          </AdminDialog>
        ) : <p className="ap-card-note">{mfaVerified ? "Chưa tải được phiên bản cấu hình." : "Xác minh MFA để nhập giới hạn."}</p>}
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
        Các thẻ chi tiết là chi phí <strong>ước tính</strong> theo USD (ngày giờ Việt Nam) = token × bảng giá Google, vì Google chỉ trả token và chỉ công bố giá bằng USD. Số tiền thật bằng VND nằm ở thẻ <strong>Giới hạn chi phí API</strong> (lấy từ Cloud Billing), cảnh báo Telegram cũng tính theo số này. Xem thêm ở
        {" "}<a className="am-link" href="https://aistudio.google.com/usage" target="_blank" rel="noreferrer">Google AI Studio</a> hoặc
        {" "}<a className="am-link" href="https://console.cloud.google.com/billing" target="_blank" rel="noreferrer">Cloud Billing</a>.
      </p>

      <div className="ap-filter fin-toolbar">
        <SlidingTabs label="Kỳ thống kê chi phí" activeKey={String(days)}
          tabs={PERIODS.map((d) => ({ key: String(d), label: `${d} ngày`, href: `/admin/ai?days=${d}` }))} />
        <a className="ap-btn is-secondary" href={pricingUrl} target="_blank" rel="noreferrer"><AdminIcon name="arrow-up-right" size={16} />Bảng giá Google</a>
      </div>

      {usage ? <>
        <SpendAlert {...usage} />
        <Kpis usage={usage} />
        {usage.pricesAvailable === false && <Banner icon="alert" title="Tạm thời chưa lấy được bảng giá Google" text="Token vẫn được đếm; chi phí sẽ hiện lại khi lấy được giá." />}
        {!!usage.unpricedModels?.length && <Banner icon="alert" title={`Model chưa có giá: ${usage.unpricedModels.join(", ")}`} text="Token của các model này không được cộng vào chi phí." />}
        <Card receipt eyebrow={`Từng ngày · ${days} ngày gần nhất`} title="Biểu đồ chi phí">
          {usage.daily.some((d) => d.costUsd > 0 || d.requests > 0)
            ? <AiCostChart daily={usage.daily} />
            : <p className="ap-card-note">Chưa có lượt gọi Gemini trong khoảng thời gian này.</p>}
        </Card>
        <div className="ai-cost-row">
          <ModelsCard usage={usage} query={query} />
          <div className="ai-cost-side">
            <SpendCapCard usage={usage} revision={settings?.settings.revision} mfaVerified={mfaVerified} query={query} />
          </div>
        </div>
      </> : <Banner tone="danger" icon="alert" title="Chưa tải được dữ liệu chi phí" text="Tải lại trang để xem chi phí và ngân sách. Cấu hình khoá bên dưới vẫn dùng được." />}

      {settings ? <AiSettingsCard aiSettings={settings} query={query} mfaVerified={mfaVerified} />
        : <Banner tone="danger" icon="alert" title="Chưa tải được cấu hình Gemini" text="Tải lại trang để xem khoá, model và lịch sử thay đổi." />}
    </>
  );
}
