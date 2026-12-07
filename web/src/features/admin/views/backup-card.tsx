import { SubmitButton } from "@/core/ui/submit-button";
import { requestBackupRunAction, saveBackupSettingsAction } from "../backup-actions";
import {
  BACKUP_OFFSITE_LABELS, BACKUP_STATUS_LABELS, backupErrorText, backupSettingsSummary, formatBackupSize,
} from "../backup-settings-form";
import { AdminIcon } from "../ui/admin-icon";
import { Card, Chip, formatDateTime, relativeTime, type ChipTone } from "../ui/paper";
import type { ViewProps } from "./shared";
import "./backup-card.css";

const STATUS_TONES: Record<string, ChipTone> = { queued: "outline", running: "warning", ok: "success", failed: "danger" };
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const SETTINGS_FORM = "backup-settings-form";

/** "03:00 · 08/12" in Vietnam time, short enough for a KPI value. */
function shortTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", ...options }).format(date);
  return `${part({ hour: "2-digit", minute: "2-digit", hour12: false })} · ${part({ day: "2-digit", month: "2-digit" })}`;
}

function Stat({ icon, tone, label, value, note }: { icon: string; tone: "mint" | "coral" | "blue" | "cream"; label: string; value: string; note: string }) {
  return (
    <article className="bk-stat">
      <span className={`bk-stat-icon ap-tone-${tone}`}><AdminIcon name={icon} size={18} /></span>
      <div className="bk-stat-text">
        <span className="bk-stat-label">{label}</span>
        <b className="bk-stat-value">{value}</b>
        <span className="bk-stat-note">{note}</span>
      </div>
    </article>
  );
}

/** Database backups: schedule, retention, "Sao lưu ngay" and the latest runs. */
export function BackupCard(p: ViewProps) {
  const b = p.backups;
  if (!b) return null;
  const s = b.settings;
  const disabled = !p.mfaVerified;
  const active = b.runs.some((run) => run.status === "queued" || run.status === "running");
  const last = b.runs.find((run) => run.status === "ok" || run.status === "failed");
  const error = backupErrorText(p.query.backupError);
  return (
    <section id="backups" className="bk-section" aria-labelledby="backups-title">
      <header className="bk-title">
        <div>
          <p className="ap-eyebrow">Hệ thống</p>
          <h2 id="backups-title">Sao lưu cơ sở dữ liệu</h2>
        </div>
        <Chip tone={s.enabled ? "success" : "outline"} icon={s.enabled ? "check" : undefined}>{s.enabled ? "Đang bật" : "Đang tắt"}</Chip>
      </header>

      {p.query.backupSaved && <div className="fs-final-success" role="status"><span><AdminIcon name="check" size={20} /></span><div><b>Đã lưu cấu hình sao lưu</b><p>Phiên bản v{s.revision}; worker áp dụng ở lần kiểm tra kế tiếp (tối đa 1 phút).</p></div></div>}
      {p.query.backupQueued && <div className="fs-final-success" role="status"><span><AdminIcon name="check" size={20} /></span><div><b>Đã xếp lịch sao lưu ngay</b><p>Worker bắt đầu trong khoảng 1 phút; tải lại trang để xem kết quả.</p></div></div>}
      {error && <p className="av-error" role="alert">{error}</p>}

      <div className="fs-final-grid bk-grid">
        <div className="fs-final-main">
          <div className="bk-stats bk-order-stats">
            <Stat icon="shield" tone={b.lastSuccessAt ? "mint" : "coral"} label="Thành công gần nhất"
              value={b.lastSuccessAt ? relativeTime(b.lastSuccessAt) : "Chưa có"} note={b.lastSuccessAt ? formatDateTime(b.lastSuccessAt) : "Bật lịch hoặc bấm Sao lưu ngay"} />
            <Stat icon="calendar" tone="blue" label="Lần tự động kế tiếp"
              value={s.enabled && b.nextRunAt ? shortTime(b.nextRunAt) : "Đang tắt"} note="Giờ Việt Nam" />
            <Stat icon="alert" tone={last?.status === "failed" ? "coral" : "cream"} label="Lần chạy gần nhất"
              value={last ? BACKUP_STATUS_LABELS[last.status] : "—"} note={last?.message || (last ? formatDateTime(last.finishedAt ?? last.requestedAt) : "Chưa chạy lần nào")} />
          </div>

          <form id={SETTINGS_FORM} className="fs-final-form bk-order-settings" action={saveBackupSettingsAction}>
            <fieldset disabled={disabled} className="bk-fieldset">
              <input type="hidden" name="revision" value={s.revision} />
              <Card eyebrow="Lịch tự động" title="Sao lưu hằng ngày"
                actions={<label className="fs-switch-control"><span className="ap-sr">Bật sao lưu tự động</span><span className="ap-switch"><input aria-label="Bật sao lưu tự động" type="checkbox" name="enabled" defaultChecked={s.enabled} /><span /></span></label>}>
                <div className="fs-final-body">
                  <div className="bk-fields">
                    <div className="fs-final-field"><label htmlFor="backup-hour">Giờ chạy (giờ Việt Nam)</label>
                      <select id="backup-hour" name="hour" defaultValue={s.hour} required>{HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}</select></div>
                    <div className="fs-final-field"><label htmlFor="backup-keep-local">Số bản giữ trên VPS (1–30)</label>
                      <input id="backup-keep-local" name="keepLocal" type="number" min={1} max={30} step={1} defaultValue={s.keepLocal} required /></div>
                  </div>
                  <p className="bk-hint"><AdminIcon name="lock" size={14} />Bản dump PostgreSQL (dữ liệu app, tài khoản đăng nhập, metadata storage) được mã hoá bằng khoá age; chỉ người giữ khoá bí mật mới khôi phục được. Ảnh và tệp trong Storage không nằm trong bản này.</p>
                </div>
              </Card>
              <Card eyebrow="Bản sao ngoài VPS" title="Gửi thêm một bản lên Cloudflare R2"
                actions={<label className="fs-switch-control"><span className="ap-sr">Gửi bản sao lên R2</span><span className="ap-switch"><input aria-label="Gửi bản sao lên R2" type="checkbox" name="offsiteEnabled" defaultChecked={s.offsiteEnabled} /><span /></span></label>}>
                <div className="fs-final-body">
                  <div className="bk-fields">
                    <div className="fs-final-field"><label htmlFor="backup-keep-offsite">Số bản giữ trên R2 (1–365)</label>
                      <input id="backup-keep-offsite" name="keepOffsite" type="number" min={1} max={365} step={1} defaultValue={s.keepOffsite} required /></div>
                  </div>
                  <p className="bk-hint"><AdminIcon name="shield" size={14} />Bucket riêng tư picket-db-backups. Bản cũ chỉ bị xoá sau khi bản mới đã tải lên thành công.</p>
                </div>
              </Card>
            </fieldset>
          </form>

          <Card className="bk-order-history" eyebrow="Lịch sử chạy" title="10 lần sao lưu gần nhất">
            {b.runs.length === 0 ? <p className="bk-empty">Chưa có lần sao lưu nào.</p> : (
              <ol className="bk-runs" aria-label="Lịch sử sao lưu">
                {b.runs.map((run) => (
                  <li key={run.id}>
                    <Chip tone={STATUS_TONES[run.status] ?? "neutral"}>{BACKUP_STATUS_LABELS[run.status] ?? run.status}</Chip>
                    <div className="bk-run-text">
                      <b>{run.trigger === "manual" ? "Thủ công" : "Tự động"} · {formatDateTime(run.finishedAt ?? run.requestedAt)}</b>
                      <small>{[run.message, run.requestedBy && `yêu cầu bởi ${run.requestedBy}`].filter(Boolean).join(" · ") || (run.filename ?? "")}</small>
                    </div>
                    {run.status === "ok" && <span className="bk-run-meta">{formatBackupSize(run.bytes)} · {run.tables} bảng<br />{BACKUP_OFFSITE_LABELS[run.offsite] ?? run.offsite}</span>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="fs-final-side">
          <Card receipt className="bk-order-confirm" eyebrow="Xác nhận thay đổi">
            <div className="fs-final-body">
              <div className="fs-final-field"><label htmlFor="backup-reason">Lý do thay đổi (bắt buộc)</label>
                <input id="backup-reason" form={SETTINGS_FORM} name="reason" minLength={5} maxLength={500} required disabled={disabled} placeholder="Ví dụ: bật sao lưu hằng đêm" /></div>
              <div className="fs-actions"><SubmitButton form={SETTINGS_FORM} className="ap-btn" disabled={disabled}>Lưu cấu hình sao lưu</SubmitButton></div>
              <p className="fs-final-hint">Phiên bản cấu hình hiện tại: v{s.revision} · {formatDateTime(s.updatedAt)}</p>
            </div>
          </Card>

          <form className="fs-final-form bk-order-run" action={requestBackupRunAction}>
            <fieldset disabled={disabled || active} className="bk-fieldset">
              <Card receipt eyebrow="Sao lưu ngay">
                <div className="fs-final-body">
                  <div className="fs-final-field"><label htmlFor="backup-run-reason">Lý do (bắt buộc)</label>
                    <input id="backup-run-reason" name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: trước khi chạy migration" /></div>
                  <div className="fs-actions"><SubmitButton className="ap-btn is-secondary">{active ? "Đang có lần chạy" : "Sao lưu ngay"}</SubmitButton></div>
                  <p className="fs-final-hint">Tối đa 6 lần thủ công mỗi 24 giờ, mỗi lần một bản.</p>
                </div>
              </Card>
            </fieldset>
          </form>

          {!!b.history.length && (
            <Card className="bk-order-log" eyebrow="Thay đổi cấu hình" title="Gần đây">
              <ol className="bk-log">{b.history.slice(0, 5).map((h, i) => <li key={i}><b>{backupSettingsSummary(h.after ?? {})}</b><small>{formatDateTime(h.createdAt)} · {h.reason}</small></li>)}</ol>
            </Card>
          )}
        </div>
      </div>
    </section>
  );
}
