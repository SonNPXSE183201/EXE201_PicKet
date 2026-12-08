import { aiModelPrice, aiSettingsSummary } from "../ai-settings-form";
import { AiSettingsForm } from "../components/ai-settings-form";
import { saveAiSettingsAction } from "../payment-actions";
import { Card, Chip, formatDateTime, formatNumber } from "../ui/paper";
import { AdminPager } from "../ui/admin-pager";
import { AI_LOG_PAGE_SIZE, type AiSettingsView, type Query } from "./shared";

const ERRORS: Record<string, string> = {
  stale: "Cấu hình vừa được người khác thay đổi. Tải lại trang rồi lưu lại.",
  rejected: "Google từ chối khoá hoặc model này (model đã ngừng, sai mã, hoặc khoá chưa bật thanh toán). Chọn model khác trong danh sách hoặc kiểm tra khoá thuộc project PicKet.",
  unavailable: "Không kiểm tra được khoá với Google lúc này. Thử lại sau ít phút.",
  forbidden: "Cần quyền Quản lý khoá và model AI và phiên đã xác thực MFA. Đăng nhập lại rồi xác thực MFA.",
  key: "Khoá phải dài 30–200 ký tự, chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.",
  reason: "Lý do cần 5–500 ký tự.",
  model: "Model không nằm trong danh sách được phép.",
  revision: "Phiên bản cấu hình không hợp lệ. Tải lại trang rồi thử lại.",
};

/* Gemini key and model for the AI workers (Học tài chính). Rotation applies within a minute. */
export function AiSettingsCard(p: { aiSettings: AiSettingsView; query: Query; mfaVerified: boolean }) {
  const a = p.aiSettings;
  const s = a.settings;
  const current = a.models?.find((m) => m.id === s.model);
  const error = p.query.aiError ? ERRORS[p.query.aiError] ?? "Chưa lưu được. Kiểm tra khoá, lý do và quyền rồi thử lại." : undefined;
  return (
    <Card receipt eyebrow="Khoá & model AI" title="Gemini API" actions={<div className="av-ai-actions"><Chip tone="outline">v{formatNumber(s.revision)}</Chip>
      <AiSettingsForm key={s.revision} settings={s} models={a.models} disabled={!p.mfaVerified} action={saveAiSettingsAction} error={error} /></div>}>
      <div className="av-card-body">
        {p.query.aiSaved && <p className="av-ok" role="status">Đã lưu khoá &amp; model AI. Worker áp dụng trong khoảng 1 phút.</p>}
        {error && <p className="av-error" role="alert">{error}</p>}
        <dl className="av-ai-facts">
          <div>
            <dt>Model đang dùng</dt>
            <dd><b>{current && current.displayName !== current.id ? current.displayName : s.model}</b>
              <small>{current ? aiModelPrice(current) : s.model}</small></dd>
          </div>
          <div>
            <dt>Khoá API</dt>
            <dd><b>{s.hasKey ? `…${s.keyHint}` : "Chưa lưu khoá"}</b>
              <small>{s.hasKey ? (s.rotatedAt ? `Xoay lúc ${formatDateTime(s.rotatedAt)}` : "Lưu trong Supabase Vault") : "Worker đang dùng khoá trong env của VPS"}</small></dd>
          </div>
          <div>
            <dt>Model khả dụng</dt>
            <dd><b>{a.modelsError ? "Không lấy được" : a.models?.length ? `${formatNumber(a.models.length)} model` : "—"}</b>
              <small>{a.modelsError ? "Google không trả danh sách; nhập mã model khi sửa" : s.hasKey ? "Khoá hiện tại gọi được, kèm giá Google" : "Lưu khoá để xem danh sách"}</small></dd>
          </div>
        </dl>
        {!!a.history.length && (
          <>
            <h3 className="av-log-title">Lịch sử thay đổi cấu hình AI</h3>
            <ol className="av-log" aria-label="Lịch sử thay đổi cấu hình AI">
              {a.history.map((h, i) => <li key={i}><b>{aiSettingsSummary(h.before ?? {})} → {aiSettingsSummary(h.after ?? {})}</b><small>{formatDateTime(h.createdAt)} · {h.reason}</small></li>)}
            </ol>
            {/* Server-side pages (?ailog=), like the verification card. */}
            {typeof a.historyTotal === "number" && (
              <AdminPager base="/admin/ai" query={p.query} page={a.historyPage ?? 0} total={a.historyTotal}
                pageSize={a.historyPageSize ?? AI_LOG_PAGE_SIZE} pageParam="ailog" clear={["aiSaved", "aiError", "budgetSaved", "budgetError", "capSaved", "capError"]} />
            )}
          </>
        )}
      </div>
    </Card>
  );
}
