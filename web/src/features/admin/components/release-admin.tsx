import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import { saveReleaseAction } from "../payment-actions";
import { landingReleaseFormAction } from "../landing-release-actions";
import { MIN_SUPPORTED_WARNINGS } from "../release-min-guard";
import { canPublishLanding, canReadReleaseRegistry, formatMegabytes, landingHasPendingJob, landingRowAction, landingStatusView, type LandingReleasePageView } from "../landing-release";
import { emptyChannelText, historyPage, mergeReleaseHistory, type HistoryRow } from "../release-history";
import { AdminDialog } from "./admin-dialog";
import { LandingUploadDialog } from "./landing-apk-upload";
import { AdminPager } from "../ui/admin-pager";
import { Banner, Card, Chip, Field, Table, formatDateTime, relativeTime, type ChipTone, type Column } from "../ui/paper";
import "./modules.css";

type Query = Record<string, string | undefined>;
type Release = {
  id: string;
  channel: string;
  version_name: string;
  version_code: number;
  status: string;
  rollout_percent: number | null;
  sha256: string | null;
  bytes: number | null;
  filename: string | null;
  abi: string | null;
  min_sdk: number | null;
  min_supported_code: number | null;
  notes_vi: string | null;
  notes_en: string | null;
  released_at: string | null;
  created_at?: string | null;
  verified_at: string | null;
  verified_by: string | null;
  revision: number;
  audit: { id: number; source: string; reason: string; created_at: string }[];
};

export const RELEASE_CHANNEL_LABELS: Record<string, string> = {
  play_internal: "Google Play · Internal testing",
  play_alpha: "Google Play · Closed testing",
  play_beta: "Google Play · Open testing",
  play_production: "Google Play · Production",
  apkpure: "APKPure",
  landing: "Landing page (picketfinance.com)",
};
const STATUS_LABELS: Record<string, string> = {
  draft: "Bản nháp",
  submitted: "Đã nộp",
  in_review: "Đang duyệt",
  live: "Đang phát hành",
  halted: "Tạm dừng",
  superseded: "Đã thay thế",
};
const STATUS_TONES: Record<string, ChipTone> = {
  draft: "outline",
  submitted: "warning",
  in_review: "warning",
  live: "success",
  halted: "danger",
  superseded: "outline",
};
const VERIFIED_LABELS: Record<string, string> = {
  play_api: "Play API",
  landing_probe: "Kiểm tra landing",
  manual: "Nhập tay",
};
const CARD_TONES = ["is-lilac", "is-mint", "is-blue", "is-peach", "is-coral", "is-cream"];
const PAGE_SIZE = 10;
/** Landing uploads merged into the history (the RPC pages at most 50; older uploads stay in the registry rows). */
const LANDING_HISTORY_LIMIT = 50;
const time = (iso: string | null) => (iso ? formatDateTime(iso) : "—");
const editable = (channel: string) => !channel.startsWith("play_");

/* Figma › Admin Web › 16 · Phiên bản (152:7753): channel cards, then one "Lịch sử phát hành" table
   for the registry and the landing APK uploads. Editing (and adding an APKPure record) happens in a
   modal; "Phát hành APK" opens the chunked upload in a modal beside the heading. */
export async function ReleaseAdmin({ query }: { query: Query }) {
  const { api, accessToken, mfaVerified, role, permissions } = await requireApiSession("admin");
  const canLanding = canPublishLanding(role, permissions);
  let landing: LandingReleasePageView | undefined;
  if (canLanding) {
    try {
      const loaded = await api.adminLandingReleases(accessToken, { page: 0, pageSize: LANDING_HISTORY_LIMIT });
      if (Array.isArray(loaded?.rows)) landing = loaded;
    } catch {
      landing = undefined; // Older API/database: landing uploads are simply not listed.
    }
  }
  // Staff with only release.landing.publish (no releases.read) see just the landing uploads.
  const registry = canReadReleaseRegistry(role, permissions);
  if (!registry && !landing) {
    return <Banner tone="danger" icon="alert" title="Chưa tải được danh sách APK landing" text="Kiểm tra kết nối API và migration rồi thử lại." />;
  }
  const data = registry
    ? await api.adminReleases<{ live: Record<string, { versionName: string; versionCode: number; verifiedAt: string | null }>; releases: Release[]; warnings: string[] }>(accessToken)
    : { live: {}, releases: [] as Release[], warnings: [] as string[] };

  const history = mergeReleaseHistory(data.releases, landing?.rows ?? []);
  const { page: releasePage, rows: visible } = historyPage(history, query.page, PAGE_SIZE);
  const publishing = (landing?.rows ?? []).some((r) => r.status === "publishing");
  const pending = landingHasPendingJob(landing?.rows ?? []);
  const reopen = query.error === "confirm-above_live" || query.error === "confirm-above_previous" || query.error === "min" || query.error === "save";

  const columns: Column<HistoryRow<Release>>[] = [
    { key: "version", label: "Phiên bản", render: (r) => (
      <span className="am-apk-ver">
        <b className="am-ver">{r.versionName ?? "Chưa xác định"}{r.versionCode !== null && <> <small>({r.versionCode})</small></>}</b>
        {!r.release && r.landing?.filename && <code>{r.landing.filename}</code>}
      </span>
    ) },
    { key: "channel", label: "Kênh", render: (r) => RELEASE_CHANNEL_LABELS[r.channel] ?? r.channel },
    { key: "status", label: "Trạng thái", render: (r) => {
      if (r.release) return <Chip tone={STATUS_TONES[r.release.status] ?? "outline"}>{STATUS_LABELS[r.release.status] ?? r.release.status}</Chip>;
      const s = landingStatusView(r.landing!);
      return <span className="am-apk-status"><Chip tone={s.tone}>{s.label}</Chip>{s.detail && <small>{s.detail}</small>}</span>;
    } },
    { key: "rollout", label: "Rollout", align: "right", render: (r) => (r.release?.rollout_percent === null || r.release?.rollout_percent === undefined ? "—" : `${r.release.rollout_percent}%`) },
    { key: "min", label: "Bắt buộc từ", align: "right", render: (r) => r.release?.min_supported_code ?? "—" },
    { key: "bytes", label: "Dung lượng", align: "right", render: (r) => formatMegabytes(r.bytes) },
    { key: "uploaded", label: "Tải lên", render: (r) => (r.landing
      ? <span className="am-apk-uploaded"><span>{formatDateTime(r.landing.createdAt)}</span>{r.landing.createdBy && <span title={r.landing.createdBy}>{r.landing.createdBy}</span>}</span>
      : "—") },
    { key: "verified", label: "Xác minh", muted: true, render: (r) => <span className="am-apk-verified">{r.release ? `${r.release.verified_by ? VERIFIED_LABELS[r.release.verified_by] ?? r.release.verified_by : "Chưa"} · ${relativeTime(r.release.verified_at)}` : "—"}</span> },
    { key: "actions", label: "Thao tác", align: "right", render: (r) => {
      const action = r.landing && landing ? landingRowAction(r.landing, landing.current, publishing) : null;
      return (
        <span className="am-row-actions">
          {r.release && registry && (
            <AdminDialog title={`${RELEASE_CHANNEL_LABELS[r.release.channel] ?? r.release.channel} ${r.release.version_name} (${r.release.version_code})`}
              trigger={editable(r.release.channel) ? "Sửa" : "Ghi chú"} triggerClassName="am-text-btn" size="wide" sheet
              triggerLabel={`${editable(r.release.channel) ? "Sửa" : "Ghi chú"} ${r.release.version_name} (${r.release.version_code})`}
              defaultOpen={reopen && query.edit === r.release.id}>
              <ReleaseForm release={r.release} query={query} mfaVerified={mfaVerified} />
            </AdminDialog>
          )}
          {action && r.landing && (
            <form action={landingReleaseFormAction}>
              <input type="hidden" name="id" value={r.landing.id} />
              <input type="hidden" name="intent" value={action} />
              <SubmitButton className={`ap-btn is-sm${action === "rollback" ? " is-secondary" : ""}`} disabled={!mfaVerified}>{action === "publish" ? "Phát hành" : "Khôi phục"}</SubmitButton>
            </form>
          )}
          {!r.release && !action && "—"}
        </span>
      );
    } },
  ];

  return (
    <>
      {data.warnings.map((w) => <Banner key={w} tone="warning" icon="alert" title={w} />)}
      {query.saved && <Banner tone="success" icon="check" title="Đã lưu phiên bản" />}
      {query.apkQueued && <Banner tone="success" icon="check" title={query.apkQueued === "rollback" ? "Đã yêu cầu khôi phục APK landing" : "Đã yêu cầu phát hành APK landing"}
        text="Landing cập nhật trong vài phút; thẻ kênh Landing đổi sau lượt đối chiếu release.json kế tiếp." />}
      {query.apkError && <Banner tone="danger" icon="alert" title="Chưa gửi được yêu cầu APK landing"
        text={query.apkError === "state" ? "Trạng thái vừa thay đổi hoặc đang có lượt phát hành khác. Tải lại trang rồi thử lại." : "Kiểm tra quyền và MFA."} />}

      {registry && (
        <>
          <p className="ap-card-note am-lead">
            Trạng thái Google Play được đọc tự động qua Play API (chỉ đọc, không bao giờ sửa Closed testing). Landing được đối chiếu với
            release.json công khai. APKPure cập nhật tay vì portal không có API.
          </p>
          <section className="am-chan-grid" aria-label="Đang phát hành theo kênh">
            {Object.keys(RELEASE_CHANNEL_LABELS).map((channel, i) => {
              const live = data.live[channel];
              return (
                <article key={channel} className={`am-chan ${CARD_TONES[i % CARD_TONES.length]}${live ? "" : " is-empty"}`}>
                  <header>
                    <b>{live ? `v${live.versionName}` : "—"}</b>
                    {live ? <Chip tone="success">Đang phát hành</Chip> : <Chip tone="outline">{channel === "play_beta" ? "Không dùng" : "Chưa có"}</Chip>}
                  </header>
                  <div className="am-chan-body">
                    <span>{RELEASE_CHANNEL_LABELS[channel]}</span>
                    <small>{live ? `Code ${live.versionCode} · xác minh ${relativeTime(live.verifiedAt)}` : emptyChannelText(channel)}</small>
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}

      <Card receipt eyebrow="Tất cả bản" title="Lịch sử phát hành" className="am-history"
        actions={<>
          {registry && (
            <AdminDialog title="Thêm bản APKPure" trigger="Thêm bản APKPure" triggerClassName="ap-btn is-secondary" size="wide" sheet defaultOpen={reopen && query.new === "1"}>
              <ReleaseForm query={query} mfaVerified={mfaVerified} />
            </AdminDialog>
          )}
          {landing && <LandingUploadDialog disabled={!mfaVerified} />}
        </>}>
        {pending && <p className="ap-card-note" role="status">Đang có APK landing chờ máy chủ xử lý (khoảng 1–5 phút). Tải lại trang để xem kết quả.</p>}
        <Table columns={columns} rows={visible} caption="Lịch sử phát hành" rowKey={(r) => r.key} empty="Chưa có bản phát hành nào." />
        <AdminPager base="/admin/releases" query={query} page={releasePage} total={history.length} pageSize={PAGE_SIZE} clear={["edit", "new", "error", "saved", "apkQueued", "apkError"]} />
      </Card>
    </>
  );
}

/* Same fields, validation and MFA as the former side form, now inside a modal:
   edit mode for a registry row, create mode for a manual APKPure record. */
function ReleaseForm({ release: form, query, mfaVerified }: { release?: Release; query: Query; mfaVerified: boolean }) {
  const mine = form ? query.edit === form.id : query.new === "1";
  const error = mine ? query.error : undefined;
  return (
    <>
      {(error === "confirm-above_live" || error === "confirm-above_previous") && (
        <p className="am-error" role="alert">{MIN_SUPPORTED_WARNINGS[error.slice(8) as keyof typeof MIN_SUPPORTED_WARNINGS]} Tích ô xác nhận bên dưới rồi lưu lại nếu bạn chắc chắn.</p>
      )}
      {error === "min" && <p className="am-error" role="alert">Mã bắt buộc cập nhật phải là số nguyên dương và không được lớn hơn version code của chính bản này.</p>}
      {error === "save" && <p className="am-error" role="alert">Không lưu được. Kiểm tra MFA, lý do, checksum (bản landing đang phát hành cần SHA-256, dung lượng, tên file) hoặc có người vừa sửa.</p>}
      <form action={saveReleaseAction} className="ap-form">
        <fieldset disabled={!mfaVerified}>
          {form ? (
            <>
              <input type="hidden" name="id" value={form.id} />
              <input type="hidden" name="revision" value={form.revision} />
            </>
          ) : (
            <Field label="Kênh">
              <select name="channel" defaultValue="apkpure">
                <option value="apkpure">APKPure</option>
                <option value="landing">Landing page</option>
              </select>
            </Field>
          )}
          <div className="am-pair">
            <Field label="Version name"><input name="versionName" required pattern="\d+\.\d+\.\d+" defaultValue={form?.version_name} placeholder="1.0.10" /></Field>
            <Field label="Version code"><input name="versionCode" type="number" min={1} required defaultValue={form?.version_code} /></Field>
          </div>
          {(!form || editable(form.channel)) && (
            <Field label="Trạng thái">
              <select name="status" defaultValue={form?.status ?? "draft"}>
                {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
          )}
          <Field label="SHA-256"><input name="sha256" pattern="[a-f0-9]{64}" defaultValue={form?.sha256 ?? ""} /></Field>
          <div className="am-pair">
            <Field label="Dung lượng (byte)"><input name="bytes" type="number" min={1} defaultValue={form?.bytes ?? ""} /></Field>
            <Field label="Tên file APK"><input name="filename" pattern="[a-z0-9][a-z0-9.\-]*\.apk" defaultValue={form?.filename ?? ""} /></Field>
          </div>
          <div className="am-pair">
            <Field label="ABI">
              <select name="abi" defaultValue={form?.abi ?? "arm64-v8a"}>
                <option value="arm64-v8a">arm64-v8a</option>
                <option value="universal">universal</option>
              </select>
            </Field>
            <Field label="minSdk"><input name="minSdk" type="number" min={24} max={40} defaultValue={form?.min_sdk ?? 24} /></Field>
          </div>
          <Field label="Bắt buộc cập nhật nếu thấp hơn code"><input name="minSupportedCode" type="number" min={1} defaultValue={form?.min_supported_code ?? ""} /></Field>
          <p className="ap-card-note">Cảnh báo: người dùng có version code thấp hơn số này sẽ bị buộc cập nhật. Đặt cao hơn bản đang phát hành sẽ khóa toàn bộ người dùng của kênh; đặt cao hơn bản trước sẽ buộc mọi người dùng bản cũ cập nhật. Áp dụng cả cho Google Play · Production và landing.</p>
          <label className="ap-check"><input type="checkbox" name="confirmMinSupported" value="yes" /> Tôi hiểu việc này có thể buộc người dùng cập nhật và đã kiểm tra bản mới đã sẵn sàng.</label>
          <Field label="Ghi chú phát hành (VI)"><textarea name="notesVi" maxLength={2000} defaultValue={form?.notes_vi ?? ""} /></Field>
          <Field label="Release notes (EN)"><textarea name="notesEn" maxLength={2000} defaultValue={form?.notes_en ?? ""} /></Field>
          <Field label="Lý do (lưu vào nhật ký)"><input name="reason" required minLength={5} maxLength={500} /></Field>
          <div className="am-actions">
            <SubmitButton className="ap-btn">Lưu (cần MFA)</SubmitButton>
          </div>
        </fieldset>
      </form>
      {form && !!form.audit.length && (
        <>
          <hr className="ap-divider" />
          <span className="ap-eyebrow">Nhật ký</span>
          <ol className="am-log">
            {form.audit.map((a) => <li key={a.id}><b>{a.reason}</b><small>{time(a.created_at)} · {a.source}</small></li>)}
          </ol>
        </>
      )}
    </>
  );
}
