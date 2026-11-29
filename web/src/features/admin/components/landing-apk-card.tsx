import { SubmitButton } from "@/core/ui/submit-button";
import { LandingApkUpload } from "./landing-apk-upload";
import { landingReleaseFormAction } from "../landing-release-actions";
import { formatMegabytes, landingHasPendingJob, landingRowAction, landingStatusView, LANDING_RELEASE_PAGE_SIZE, type LandingReleasePageView, type LandingReleaseRow } from "../landing-release";
import { AdminPager } from "../ui/admin-pager";
import { Card, Chip, Table, formatDateTime, type Column } from "../ui/paper";
import "./modules.css";

export const LANDING_RELEASES_PATH = "/admin/releases";

const versionText = (r: Pick<LandingReleaseRow, "version" | "versionCode">) => (r.version ? <>{r.version} <small>({r.versionCode})</small></> : "Chưa xác định");

/* "Phát hành APK landing" on the Phiên bản page: same split as the registry above — the paged list
   (receipt card, table that stacks into rows ≤720 px) beside the upload card that mirrors
   "Ghi nhận mới". Upload → worker verification → Phát hành; earlier releases can be restored.
   Shown with release.landing.publish; buttons need MFA (enforced again by the database). */
export function LandingApkCard({ landing: l, query, mfaVerified }: { landing: LandingReleasePageView; query: Record<string, string | undefined>; mfaVerified: boolean }) {
  // The database also refuses a second publish job; this only hides buttons that would fail.
  const publishing = l.rows.some((r) => r.status === "publishing");
  const pending = landingHasPendingJob(l.rows);
  const columns: Column<LandingReleaseRow>[] = [
    { key: "version", label: "Phiên bản", render: (r) => <span className="am-apk-ver"><b className="am-ver">{versionText(r)}</b>{r.filename && <code>{r.filename}</code>}</span> },
    { key: "status", label: "Trạng thái", render: (r) => { const s = landingStatusView(r); return <span className="am-apk-status"><Chip tone={s.tone}>{s.label}</Chip>{s.detail && <small>{s.detail}</small>}</span>; } },
    { key: "notes", label: "Ghi chú", muted: true, render: (r) => <span className="am-apk-notes">{r.notes || "—"}</span> },
    { key: "bytes", label: "Dung lượng", align: "right", render: (r) => formatMegabytes(r.bytes ?? r.declaredBytes) },
    { key: "createdAt", label: "Tải lên", align: "right", render: (r) => <span className="am-apk-status">{formatDateTime(r.createdAt)}{r.createdBy && <small>{r.createdBy}</small>}</span> },
    { key: "action", label: "Thao tác", align: "right", render: (r) => {
      const action = landingRowAction(r, l.current, publishing);
      if (!action) return "—";
      return (
        <form action={landingReleaseFormAction} className="am-actions">
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="intent" value={action} />
          <SubmitButton className={`ap-btn is-sm${action === "rollback" ? " is-secondary" : ""}`} disabled={!mfaVerified}>{action === "publish" ? "Phát hành" : "Khôi phục"}</SubmitButton>
        </form>
      );
    } },
  ];
  return (
    <div className="ap-split am-split am-apk">
      <Card receipt eyebrow="APK landing" title="Lịch sử APK landing"
        actions={l.current ? <Chip tone="success">Đang phát hành v{l.current.version}</Chip> : <Chip tone="outline">Chưa phát hành qua trang này</Chip>}>
        {query.apkQueued && <p className="am-message" role="status">{query.apkQueued === "rollback" ? "Đã yêu cầu khôi phục." : "Đã yêu cầu phát hành."} Landing cập nhật trong vài phút; thẻ kênh Landing ở trên đổi sau lượt đối chiếu release.json kế tiếp.</p>}
        {query.apkError && <p className="am-error" role="alert">{query.apkError === "state"
          ? "Trạng thái bản phát hành vừa thay đổi hoặc đang có lượt phát hành khác. Tải lại trang rồi thử lại."
          : "Chưa gửi được yêu cầu. Kiểm tra quyền và MFA."}</p>}
        {pending && <p className="ap-card-note" role="status">Đang có yêu cầu chờ máy chủ xử lý (khoảng 1–5 phút). Tải lại trang để xem kết quả.</p>}
        <Table columns={columns} rows={l.rows} caption="Lịch sử APK landing" empty="Chưa có APK nào được tải lên." rowKey={(r) => r.id} />
        <AdminPager base={LANDING_RELEASES_PATH} query={query} page={l.page} total={l.total} pageSize={l.pageSize || LANDING_RELEASE_PAGE_SIZE} pageParam="apkPage" clear={["apkQueued", "apkError", "saved", "error"]} />
      </Card>

      <Card eyebrow="Phát hành APK" title="Bản tải trên landing">
        <p className="ap-card-note">Tải APK đã ký; máy chủ kiểm tra gói com.picket.mobile, chữ ký phát hành, versionCode lớn hơn bản đang phát hành, dung lượng và SHA-256 rồi mới cho Phát hành. Bản cũ được giữ để Khôi phục.</p>
        <LandingApkUpload disabled={!mfaVerified} />
      </Card>
    </div>
  );
}
