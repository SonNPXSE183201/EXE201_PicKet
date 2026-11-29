import { SubmitButton } from "@/core/ui/submit-button";
import { LandingApkUpload } from "../components/landing-apk-upload";
import { landingReleaseFormAction } from "../landing-release-actions";
import { formatMegabytes, landingHasPendingJob, landingRowAction, landingStatusView, LANDING_RELEASE_PAGE_SIZE, type LandingReleaseRow } from "../landing-release";
import { AdminIcon } from "../ui/admin-icon";
import { AdminPager } from "../ui/admin-pager";
import { Card, Chip, Table, formatDateTime, type Column } from "../ui/paper";
import type { ViewProps } from "./shared";

const versionText = (r: Pick<LandingReleaseRow, "version" | "versionCode">) => (r.version ? `${r.version} (${r.versionCode})` : "Chưa xác định");

/* "Phát hành APK landing": upload → worker verification → publish; earlier releases can be restored.
   Shown with release.landing.publish; buttons need MFA (enforced again by the database). */
export function LandingApkCard(p: ViewProps) {
  const l = p.landingReleases;
  if (!l) return null;
  // The database also refuses a second publish job; this only hides buttons that would fail.
  const publishing = l.rows.some((r) => r.status === "publishing");
  const pending = landingHasPendingJob(l.rows);
  const columns: Column<LandingReleaseRow>[] = [
    { key: "version", label: "Phiên bản", render: (r) => <span><b>{versionText(r)}</b>{r.filename && <small className="ao-mono" style={{ display: "block" }}>{r.filename}</small>}</span> },
    { key: "status", label: "Trạng thái", render: (r) => { const s = landingStatusView(r); return <span><Chip tone={s.tone}>{s.label}</Chip>{s.detail && <small style={{ display: "block" }}>{s.detail}</small>}</span>; } },
    { key: "notes", label: "Ghi chú", muted: true, render: (r) => r.notes || "—" },
    { key: "bytes", label: "Kích thước", align: "right", render: (r) => formatMegabytes(r.bytes ?? r.declaredBytes) },
    { key: "createdAt", label: "Tải lên", align: "right", render: (r) => <span>{formatDateTime(r.createdAt)}{r.createdBy && <small style={{ display: "block" }}>{r.createdBy}</small>}</span> },
    { key: "action", label: "Thao tác", align: "right", render: (r) => {
      const action = landingRowAction(r, l.current, publishing);
      if (!action) return "—";
      return (
        <form action={landingReleaseFormAction}>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="intent" value={action} />
          <SubmitButton className={`ap-btn is-sm${action === "rollback" ? " is-secondary" : ""}`} disabled={!p.mfaVerified}>{action === "publish" ? "Phát hành" : "Khôi phục"}</SubmitButton>
        </form>
      );
    } },
  ];
  return (
    <Card receipt eyebrow="Landing picketfinance.com" title="Phát hành APK landing"
      actions={l.current ? <Chip tone="coral">Đang phát hành {versionText(l.current)}</Chip> : <Chip tone="outline">Chưa phát hành qua trang này</Chip>}>
      <div className="av-card-body">
        <p className="ap-card-note">Tải APK đã ký lên; máy chủ kiểm tra gói <b>com.picket.mobile</b>, chữ ký phát hành, versionCode lớn hơn bản đang phát hành, kích thước và SHA-256, rồi mới cho phát hành. Bản cũ được giữ để khôi phục. Cần quyền <b>Phát hành APK trên landing</b> và xác thực MFA.</p>
        {p.query.apkQueued && <p className="av-ok" role="status">{p.query.apkQueued === "rollback" ? "Đã yêu cầu khôi phục." : "Đã yêu cầu phát hành."} Landing sẽ cập nhật trong vài phút.</p>}
        {p.query.apkError && <p className="av-error" role="alert">{p.query.apkError === "state"
          ? "Trạng thái bản phát hành vừa thay đổi hoặc đang có lượt phát hành khác. Tải lại trang rồi thử lại."
          : "Chưa gửi được yêu cầu. Kiểm tra quyền và MFA."}</p>}
        <LandingApkUpload disabled={!p.mfaVerified} />
        {pending && <p className="ao-warn" role="status"><AdminIcon name="alert" size={18} />Đang có yêu cầu chờ máy chủ xử lý (chu kỳ khoảng 5 phút). Tải lại trang để xem kết quả.</p>}
        <h3 className="av-log-title">Các bản đã tải lên</h3>
        <Table columns={columns} rows={l.rows} caption="Các bản APK landing" empty="Chưa có APK nào được tải lên." rowKey={(r) => r.id} />
        <AdminPager base="/admin/settings" query={p.query} page={l.page} total={l.total} pageSize={l.pageSize || LANDING_RELEASE_PAGE_SIZE} pageParam="apkPage" clear={["apkQueued", "apkError"]} />
      </div>
    </Card>
  );
}
