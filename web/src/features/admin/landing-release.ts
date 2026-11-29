/* Landing APK publishing (Cấu hình ứng dụng › Phát hành APK landing): permission, file checks,
   status chips and row actions. The APK itself is verified by the admin worker on the server;
   these checks only stop obvious mistakes before a 100 MB upload starts. */

/** Database permission that shows the card and allows upload / publish / rollback. */
export const LANDING_RELEASE_PERMISSION = "release.landing.publish";
/** Releases per page on the card (`?apkPage=`), newest first. */
export const LANDING_RELEASE_PAGE_SIZE = 5;
/** Same limit as the private storage bucket. */
export const LANDING_APK_MAX_BYTES = 150 * 1024 * 1024;
export const LANDING_APK_MIME = "application/vnd.android.package-archive";
export const LANDING_NOTES_MAX = 2000;

export type LandingReleaseStatus = "uploaded" | "verifying" | "verified" | "publishing" | "rejected" | "published" | "superseded";
export type LandingReleaseRow = {
  id: string;
  version: string | null;
  versionCode: number | null;
  filename: string | null;
  sha256: string | null;
  bytes: number | null;
  declaredBytes: number;
  notes: string;
  status: LandingReleaseStatus;
  isRollback?: boolean;
  rejectReason: string | null;
  publishError: string | null;
  createdBy?: string | null;
  createdAt: string;
  verifiedAt?: string | null;
  publishedAt: string | null;
};
export type LandingReleasePageView = { total: number; page: number; pageSize: number; current: LandingReleaseRow | null; rows: LandingReleaseRow[] };

export function canPublishLanding(role: string | null, permissions?: readonly string[]) {
  return permissions ? permissions.includes(LANDING_RELEASE_PERMISSION) : role === "owner";
}

/** Returns a Vietnamese error, or null when the file may be uploaded. */
export function validateApkFile(file: { name: string; size: number }): string | null {
  if (!/\.apk$/i.test(file.name)) return "Chỉ nhận tệp .apk.";
  if (file.size <= 0) return "Tệp rỗng.";
  if (file.size > LANDING_APK_MAX_BYTES) return "APK vượt quá 150 MB.";
  return null;
}

export function validateNotes(notes: string): string | null {
  return notes.trim().length > LANDING_NOTES_MAX ? `Ghi chú tối đa ${LANDING_NOTES_MAX} ký tự.` : null;
}

type ChipTone = "neutral" | "success" | "warning" | "danger" | "mauve" | "coral" | "lilac" | "outline";

/** Chip label/tone plus an optional detail line (reason) for one release. */
export function landingStatusView(row: Pick<LandingReleaseRow, "status" | "rejectReason" | "publishError" | "isRollback">): { label: string; tone: ChipTone; detail?: string } {
  switch (row.status) {
    case "uploaded": return { label: "Chưa gửi kiểm tra", tone: "outline", detail: "Tải lên chưa hoàn tất hoặc chưa gửi kiểm tra." };
    case "verifying": return { label: "Đang kiểm tra", tone: "lilac", detail: "Máy chủ đang kiểm tra chữ ký, gói và phiên bản (vài phút)." };
    case "verified": return { label: "Đã kiểm tra", tone: "success", detail: row.publishError ? `Phát hành lỗi: ${row.publishError}` : undefined };
    case "publishing": return { label: row.isRollback ? "Đang khôi phục" : "Chờ phát hành", tone: "warning", detail: "Máy chủ sẽ cập nhật landing trong vài phút." };
    case "rejected": return { label: "Bị từ chối", tone: "danger", detail: row.rejectReason ?? undefined };
    case "published": return { label: "Đang phát hành", tone: "coral" };
    case "superseded": return { label: "Bản cũ", tone: "neutral", detail: row.publishError ? `Khôi phục lỗi: ${row.publishError}` : undefined };
    default: return { label: "Không rõ", tone: "outline" };
  }
}

/** Which button a row offers: publish a verified upload, or restore an earlier published one. */
export function landingRowAction(row: Pick<LandingReleaseRow, "status" | "versionCode">, current: Pick<LandingReleaseRow, "versionCode"> | null, busy: boolean): "publish" | "rollback" | null {
  if (busy) return null; // One publish job at a time.
  if (row.status === "verified") return current?.versionCode != null && row.versionCode != null && row.versionCode <= current.versionCode ? null : "publish";
  if (row.status === "superseded") return "rollback";
  return null;
}

/** True while a job is queued, so the card can tell the admin to come back. */
export function landingHasPendingJob(rows: readonly Pick<LandingReleaseRow, "status">[]) {
  return rows.some((r) => r.status === "verifying" || r.status === "publishing");
}

export function formatMegabytes(bytes: number | null | undefined) {
  return typeof bytes === "number" && bytes > 0 ? `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB` : "—";
}

/** Parses the `?apkPage=` query (0-based). */
export function landingPage(value: string | undefined) {
  return /^\d{1,5}$/.test(value ?? "") ? Number(value) : 0;
}
