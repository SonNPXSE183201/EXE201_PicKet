import { aiSettingsSummary } from "../ai-settings-form";
import { AiSettingsForm } from "../components/ai-settings-form";
import { saveAiSettingsAction } from "../payment-actions";
import { Card, Chip, formatDateTime, formatNumber } from "../ui/paper";
import type { ViewProps } from "./shared";

const ERRORS: Record<string, string> = {
  stale: "Cấu hình vừa được người khác thay đổi. Tải lại trang rồi lưu lại.",
  rejected: "Google từ chối khoá này hoặc khoá không dùng được model đã chọn. Kiểm tra khoá thuộc project PicKet và project đã bật thanh toán.",
  unavailable: "Không kiểm tra được khoá với Google lúc này. Thử lại sau ít phút.",
  forbidden: "Cần quyền Quản lý khoá và model AI và phiên đã xác thực MFA. Đăng nhập lại rồi xác thực MFA.",
  key: "Khoá phải dài 30–200 ký tự, chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.",
  reason: "Lý do cần 5–500 ký tự.",
  model: "Model không nằm trong danh sách được phép.",
  revision: "Phiên bản cấu hình không hợp lệ. Tải lại trang rồi thử lại.",
};

/* Gemini key and model for the AI workers (Học tài chính). Rotation applies within a minute. */
export function AiSettingsCard(p: ViewProps) {
  const a = p.aiSettings;
  if (!a) return null;
  const s = a.settings;
  return (
    <Card receipt eyebrow="Khoá & model AI" title="Gemini API" actions={<Chip tone="outline">Phiên bản v{formatNumber(s.revision)}</Chip>}>
      <div className="av-card-body">
        <p className="ap-card-note">
          {s.hasKey ? <>Đang dùng khoá <b>…{s.keyHint}</b>{s.rotatedAt ? <>, xoay lúc {formatDateTime(s.rotatedAt)}</> : null}.</> : <>Chưa lưu khoá: worker đang dùng khoá trong file env của VPS.</>}
          {" "}Khoá được lưu mã hoá trong Supabase Vault, kiểm tra với Google trước khi lưu và không bao giờ hiển thị lại. Worker áp dụng khoá/model mới trong khoảng 1 phút. Sau khi xoay, xoá khoá cũ trong Google AI Studio. Cần quyền <b>Quản lý khoá và model AI</b> và xác thực MFA.
        </p>
        {p.query.aiSaved && <p className="av-ok" role="status">Đã lưu khoá &amp; model AI.</p>}
        {p.query.aiError && <p className="av-error" role="alert">{ERRORS[p.query.aiError] ?? "Chưa lưu được. Kiểm tra khoá, lý do và quyền rồi thử lại."}</p>}
        <AiSettingsForm key={s.revision} settings={s} disabled={!p.mfaVerified} action={saveAiSettingsAction} />
        {!!a.history.length && (
          <ol className="av-log" aria-label="Lịch sử thay đổi khoá và model AI">
            {a.history.slice(0, 5).map((h, i) => <li key={i}><b>{aiSettingsSummary(h.after ?? {})}</b><small>{formatDateTime(h.createdAt)} · {h.reason}</small></li>)}
          </ol>
        )}
      </div>
    </Card>
  );
}
