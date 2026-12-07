/** Database permission for the "Sao lưu cơ sở dữ liệu" card. */
export const BACKUP_PERMISSION = "backup.manage";

export function canManageBackups(role: string | null, permissions?: readonly string[]) {
  return permissions ? permissions.includes(BACKUP_PERMISSION) : role === "owner";
}

export type BackupSettingsBody = {
  enabled: boolean;
  hour: number;
  keepLocal: number;
  offsiteEnabled: boolean;
  keepOffsite: number;
  revision: number;
  reason: string;
};

type FormLike = { get(name: string): unknown };

function intField(form: FormLike, name: string, min: number, max: number, code: string) {
  const value = Number(form.get(name));
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(code);
  return value;
}

function reasonField(form: FormLike) {
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 500) throw new Error("reason");
  return reason;
}

/** Reads the settings form; throws with a short code when a field is out of range. */
export function parseBackupSettingsForm(form: FormLike): BackupSettingsBody {
  return {
    enabled: form.get("enabled") === "on",
    hour: intField(form, "hour", 0, 23, "hour"),
    keepLocal: intField(form, "keepLocal", 1, 30, "keepLocal"),
    offsiteEnabled: form.get("offsiteEnabled") === "on",
    keepOffsite: intField(form, "keepOffsite", 1, 365, "keepOffsite"),
    revision: intField(form, "revision", 1, 2 ** 30, "revision"),
    reason: reasonField(form),
  };
}

/** Reads the "Sao lưu ngay" form: only a reason. */
export function parseBackupRunForm(form: FormLike): string {
  return reasonField(form);
}

const hourLabel = (hour: unknown) => `${String(Number(hour ?? 0)).padStart(2, "0")}:00`;

/** One-line summary of a settings snapshot for the change history. */
export function backupSettingsSummary(value: Record<string, unknown>): string {
  return [
    value.enabled === true ? `Tự động lúc ${hourLabel(value.hour)}` : "Tự động: tắt",
    `Giữ ${Number(value.keepLocal ?? 0)} bản trên VPS`,
    value.offsiteEnabled === true ? `R2: giữ ${Number(value.keepOffsite ?? 0)} bản` : "R2: tắt",
  ].join(" · ");
}

/** "12,3 MB" style size for backup files. */
export function formatBackupSize(bytes: unknown): string {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: unit < 2 ? 0 : 1 }).format(size)} ${units[unit]}`;
}

export const BACKUP_STATUS_LABELS: Record<string, string> = {
  queued: "Đang chờ",
  running: "Đang chạy",
  ok: "Thành công",
  failed: "Thất bại",
};

export const BACKUP_OFFSITE_LABELS: Record<string, string> = {
  skipped: "Không gửi",
  ok: "Đã lưu R2",
  failed: "Lỗi R2",
  pruned: "Đã xoá khỏi R2",
};

/** Error banner text for ?backupError= codes. */
export function backupErrorText(code: string | undefined): string | null {
  switch (code) {
    case undefined:
    case "":
      return null;
    case "stale":
      return "Cấu hình vừa được người khác thay đổi. Tải lại trang rồi lưu lại.";
    case "busy":
      return "Đang có một lần sao lưu chờ hoặc đang chạy. Đợi lần đó xong rồi thử lại.";
    case "limit":
      return "Đã yêu cầu sao lưu thủ công 6 lần trong 24 giờ qua. Thử lại sau.";
    default:
      return "Chưa lưu được. Kiểm tra quyền, MFA, giờ chạy (0–23), số bản giữ lại và lý do (5–500 ký tự).";
  }
}
