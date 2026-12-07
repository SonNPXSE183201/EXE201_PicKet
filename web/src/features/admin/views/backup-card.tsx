import { SubmitButton } from "@/core/ui/submit-button";
import { requestBackupRunAction, saveBackupSettingsAction } from "../backup-actions";
import {
  BACKUP_OFFSITE_LABELS, BACKUP_STATUS_LABELS, backupErrorText, backupSettingsSummary, formatBackupSize,
} from "../backup-settings-form";
import { AdminIcon } from "../ui/admin-icon";
import { Card, Chip, Field, Kpi, formatDateTime, relativeTime, type ChipTone } from "../ui/paper";
import type { ViewProps } from "./shared";

const STATUS_TONES: Record<string, ChipTone> = { queued: "outline", running: "warning", ok: "success", failed: "danger" };
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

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
    <section id="backups" className="fs-settings" aria-label="Sao lưu cơ sở dữ liệu">
      {p.query.backupSaved && <div className="fs-final-success" role="status"><span><AdminIcon name="check" size={20} /></span><div><b>Đã lưu cấu hình sao lưu</b><p>Phiên bản v{s.revision}; worker áp dụng ở lần kiểm tra kế tiếp (tối đa 1 phút).</p></div></div>}
      {p.query.backupQueued && <div className="fs-final-success" role="status"><span><AdminIcon name="check" size={20} /></span><div><b>Đã xếp lịch sao lưu ngay</b><p>Worker bắt đầu trong khoảng 1 phút; tải lại trang để xem kết quả.</p></div></div>}
      {error && <p className="av-error" role="alert">{error}</p>}
      <div className="ap-grid ap-grid-3">
        <Kpi icon="shield" tone={b.lastSuccessAt ? "mint" : "coral"} label="Lần sao lưu thành công gần nhất"
          value={b.lastSuccessAt ? relativeTime(b.lastSuccessAt) : "Chưa có"} note={b.lastSuccessAt ? formatDateTime(b.lastSuccessAt) : "Bật lịch tự động hoặc bấm Sao lưu ngay"} />
        <Kpi icon="calendar" tone="blue" label="Lần chạy tự động kế tiếp"
          value={s.enabled && b.nextRunAt ? formatDateTime(b.nextRunAt) : "Đang tắt"} note={`Giờ Việt Nam · giữ ${s.keepLocal} bản trên VPS${s.offsiteEnabled ? `, ${s.keepOffsite} bản trên R2` : ""}`} />
        <Kpi icon="alert" tone={last?.status === "failed" ? "coral" : "cream"} label="Lần chạy gần nhất"
          value={last ? BACKUP_STATUS_LABELS[last.status] : "—"} note={last?.message || (last ? formatDateTime(last.finishedAt ?? last.requestedAt) : "Chưa chạy lần nào")} />
      </div>

      <form className="fs-final-form" action={saveBackupSettingsAction}>
        <fieldset disabled={disabled} className="fs-final-grid"><input type="hidden" name="revision" value={s.revision} />
          <div className="fs-final-main">
            <Card eyebrow="SAO LƯU CƠ SỞ DỮ LIỆU" title="Sao lưu tự động hằng ngày"
              actions={<label className="fs-switch-control"><span className="ap-sr">Bật sao lưu tự động</span><span className="ap-switch"><input aria-label="Bật sao lưu tự động" type="checkbox" name="enabled" defaultChecked={s.enabled} /><span /></span></label>}>
              <div className="fs-final-body fs-final-fields">
                <Field label="Giờ chạy (giờ Việt Nam)">
                  <select name="hour" defaultValue={s.hour} required>{HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}</select>
                </Field>
                <Field label="Số bản giữ trên VPS (1–30)"><input name="keepLocal" type="number" min={1} max={30} step={1} defaultValue={s.keepLocal} required /></Field>
              </div>
              <p className="fs-final-hint">Mỗi bản là bản dump PostgreSQL (dữ liệu app, tài khoản đăng nhập, metadata storage) được mã hoá bằng khoá age. Chỉ người giữ khoá bí mật mới khôi phục được. Ảnh và tệp trong Storage không nằm trong bản này.</p>
            </Card>
            <Card eyebrow="BẢN SAO NGOÀI VPS" title="Gửi thêm một bản lên Cloudflare R2"
              actions={<label className="fs-switch-control"><span className="ap-sr">Gửi bản sao lên R2</span><span className="ap-switch"><input aria-label="Gửi bản sao lên R2" type="checkbox" name="offsiteEnabled" defaultChecked={s.offsiteEnabled} /><span /></span></label>}>
              <div className="fs-final-body fs-final-fields">
                <Field label="Số bản giữ trên R2 (1–365)"><input name="keepOffsite" type="number" min={1} max={365} step={1} defaultValue={s.keepOffsite} required /></Field>
              </div>
              <p className="fs-final-hint">Bucket riêng tư picket-db-backups. Bản cũ chỉ bị xoá sau khi bản mới đã tải lên thành công.</p>
            </Card>
          </div>
          <div className="fs-final-side">
            <Card receipt eyebrow="XÁC NHẬN THAY ĐỔI"><div className="fs-final-body">
              <Field label="Lý do thay đổi (bắt buộc)"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: bật sao lưu hằng đêm" /></Field>
              <div className="fs-actions"><SubmitButton className="ap-btn">Lưu cấu hình sao lưu</SubmitButton></div>
              <p className="fs-final-hint">Phiên bản cấu hình hiện tại: v{s.revision} · {formatDateTime(s.updatedAt)}</p>
            </div></Card>
          </div>
        </fieldset>
      </form>

      <form className="fs-final-form" action={requestBackupRunAction}>
        <fieldset disabled={disabled || active} className="fs-final-grid">
          <div className="fs-final-main">
            <Card eyebrow="LỊCH SỬ CHẠY" title="10 lần sao lưu gần nhất">
              {b.runs.length === 0 ? <p className="fs-final-hint">Chưa có lần sao lưu nào.</p> : (
                <ol className="av-log" aria-label="Lịch sử sao lưu">
                  {b.runs.map((run) => (
                    <li key={run.id}>
                      <b><Chip tone={STATUS_TONES[run.status] ?? "neutral"}>{BACKUP_STATUS_LABELS[run.status] ?? run.status}</Chip>{" "}
                        {run.trigger === "manual" ? "Thủ công" : "Tự động"} · {formatDateTime(run.finishedAt ?? run.requestedAt)}
                        {run.status === "ok" && <> · {formatBackupSize(run.bytes)} · {run.tables} bảng · {BACKUP_OFFSITE_LABELS[run.offsite] ?? run.offsite}</>}</b>
                      <small>{[run.message, run.requestedBy && `yêu cầu bởi ${run.requestedBy}`, run.filename].filter(Boolean).join(" · ") || " "}</small>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
          <div className="fs-final-side">
            <Card receipt eyebrow="SAO LƯU NGAY"><div className="fs-final-body">
              <Field label="Lý do (bắt buộc)"><input name="reason" minLength={5} maxLength={500} required placeholder="Ví dụ: trước khi chạy migration" /></Field>
              <div className="fs-actions"><SubmitButton className="ap-btn is-secondary">{active ? "Đang có lần chạy" : "Sao lưu ngay"}</SubmitButton></div>
              <p className="fs-final-hint">Tối đa 6 lần thủ công mỗi 24 giờ, mỗi lần một bản.</p>
            </div></Card>
          </div>
        </fieldset>
      </form>
      {!!b.history.length && <ol className="av-log" aria-label="Lịch sử thay đổi cấu hình sao lưu">{b.history.slice(0, 5).map((h, i) => <li key={i}><b>{backupSettingsSummary(h.after ?? {})}</b><small>{formatDateTime(h.createdAt)} · {h.reason}</small></li>)}</ol>}
    </section>
  );
}
