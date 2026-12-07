import { aiSettingsSummary } from "../ai-settings-form";
import { AiSettingsForm } from "../components/ai-settings-form";
import { saveAiSettingsAction } from "../payment-actions";
import { Card, Chip, formatDateTime, formatNumber } from "../ui/paper";
import { AdminPager } from "../ui/admin-pager";
import { AI_LOG_PAGE_SIZE, type ViewProps } from "./shared";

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
export function AiSettingsCard(p: ViewProps) {
  const a = p.aiSettings;
  if (!a) return null;
  const s = a.settings;
  return (
    <Card receipt eyebrow="Khoá & model AI" title="Gemini API" actions={<Chip tone="outline">Phiên bản v{formatNumber(s.revision)}</Chip>}>
      <div className="av-card-body">
        <p className="ap-card-note">
          {s.hasKey ? <>Đang dùng khoá <b>…{s.keyHint}</b>{s.rotatedAt ? <>, xoay lúc {formatDateTime(s.rotatedAt)}</> : null}.</> : <>Chưa lưu khoá: worker đang dùng khoá trong file env của VPS.</>}
          {" "}Khoá được lưu mã hoá trong Supabase Vault và không bao giờ hiển thị lại. Mỗi lần lưu, API gọi thử model đã chọn bằng khoá; Google từ chối thì không lưu. Worker áp dụng khoá/model mới trong khoảng 1 phút. Sau khi xoay, xoá khoá cũ trong Google AI Studio. Cần quyền <b>Quản lý khoá và model AI</b> và xác thực MFA.
        </p>
        {p.query.aiSaved && <p className="av-ok" role="status">Đã lưu khoá &amp; model AI.</p>}
        {p.query.aiError && <p className="av-error" role="alert">{ERRORS[p.query.aiError] ?? "Chưa lưu được. Kiểm tra khoá, lý do và quyền rồi thử lại."}</p>}
        {a.modelsError
          ? <p className="ap-card-note">Không lấy được danh sách model từ Google lúc này; nhập mã model (ví dụ gemini-3.5-flash-lite). Google vẫn kiểm tra trước khi lưu.</p>
          : !s.hasKey && <p className="ap-card-note">Lưu khoá trước, sau đó trang sẽ hiện các model Gemini mà khoá này đang gọi được.</p>}
        <AiSettingsForm key={s.revision} settings={s} models={a.models} disabled={!p.mfaVerified} action={saveAiSettingsAction} />
        {!!a.history.length && (
          <>
            <h3 className="av-log-title">Lịch sử thay đổi khoá và model</h3>
            <ol className="av-log" aria-label="Lịch sử thay đổi khoá và model AI">
              {a.history.map((h, i) => <li key={i}><b>{aiSettingsSummary(h.before ?? {})} → {aiSettingsSummary(h.after ?? {})}</b><small>{formatDateTime(h.createdAt)} · {h.reason}</small></li>)}
            </ol>
            {/* Server-side pages (?ailog=), like the verification card. */}
            {typeof a.historyTotal === "number" && (
              <AdminPager base="/admin/settings" query={p.query} page={a.historyPage ?? 0} total={a.historyTotal}
                pageSize={a.historyPageSize ?? AI_LOG_PAGE_SIZE} pageParam="ailog" clear={["aiSaved", "aiError"]} />
            )}
          </>
        )}
      </div>
    </Card>
  );
}
