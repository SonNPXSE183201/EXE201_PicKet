import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { Badge, Button, Field, IconTile, Notice, PageHeader, PaperCard, SectionHeading } from "@/core/ui/kit";
import { updatePreferences, updateProfile } from "../actions";
import { AppearanceSetting } from "./appearance-setting";
import { ProfileSubmitFeedback } from "./submit-feedback";
import "./profile.css";

interface PageProps { searchParams: Promise<{ error?: string }> }

const personas = ["Đi làm", "Sinh viên", "Tự do", "Gia đình"];
const goals = ["Hiểu chi tiêu", "Tiết kiệm", "Quản lý hóa đơn"];
const managementLinks = [
  ["/transactions", "Giao dịch", "receipt", "Ghi chép thu chi"],
  ["/accounts", "Ví & tài khoản", "wallet", "Quản lý số dư"],
  ["/budgets", "Túi ngân sách", "grid", "Theo dõi hạn mức"],
  ["/planning", "Kế hoạch", "calendar", "Lập kế hoạch tháng"],
  ["/insights", "Thống kê", "chart", "Xem xu hướng thu chi"],
  ["/receipts", "Hóa đơn", "receipt", "Lưu hóa đơn của bạn"],
  ["/keepsakes", "Đồ dùng & bảo hành", "heart", "Nhớ hạn đổi trả"],
  ["/bills", "Kỳ thanh toán", "calendar", "Theo dõi ngày đến hạn"],
  ["/subscriptions", "Khoản định kỳ", "calendar", "Quản lý thanh toán lặp lại"],
  ["/categories", "Danh mục", "grid", "Sắp xếp cách ghi chép"],
  ["/reconcile", "Đối soát số dư", "wallet", "Kiểm tra số dư ví"],
  ["/review-inbox", "Cần kiểm tra", "alert", "Xem mục đang chờ"],
  ["/notifications", "Thông báo", "bell", "Nhắc việc mới nhất"],
] as const;

const settingLinks = [
  ["/billing", "Gói sử dụng", "sparkle", "Tùy chọn gói PicKet"],
  ["/security/pin", "Đăng nhập nhanh bằng PIN", "lock", "Bảo vệ trình duyệt này"],
  ["/help", "Quyền riêng tư & trợ giúp", "help", "Tìm hiểu cách PicKet lưu dữ liệu"],
] as const;

function LinkGrid({ items }: { items: readonly (readonly [string, string, string, string])[] }) {
  return <nav className="pf-link-grid">{items.map(([href, title, icon, description]) => <Link className="pf-shortcut" href={href} key={href}><IconTile icon={icon} tone="lilac" /><span><strong>{title}</strong><small>{description}</small></span></Link>)}</nav>;
}

export default async function ProfilePage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const [{ profile }, entitlements] = await Promise.all([api.currentProfile(accessToken), api.currentEntitlements(accessToken)]);
  const { error } = await searchParams;
  if (!profile) return <PageHeader title="Chưa có hồ sơ" subtitle="Hãy hoàn thành onboarding trước khi thay đổi cài đặt." />;

  return (
    <div className="pf-page">
      <PageHeader title="Hồ sơ của bạn" subtitle="Thông tin cá nhân và cách PicKet phù hợp với bạn." />
      {error ? <Notice tone="danger">Không lưu được thay đổi. Kiểm tra thông tin rồi thử lại.</Notice> : null}

      <div className="pf-main-grid">
        <PaperCard className="pf-profile-card">
          <div className="pf-person-head">
            <span className="pf-avatar" aria-hidden="true">{profile.displayName.trim().charAt(0).toUpperCase() || "P"}</span>
            <div><h2>{profile.displayName}</h2><p>Thông tin hồ sơ chỉ hiển thị với bạn.</p></div>
          </div>
          <form action={updateProfile} className="pf-form">
            <Field id="profile-display-name" label="Tên hiển thị"><input defaultValue={profile.displayName} maxLength={120} name="displayName" required autoComplete="name" /></Field>
            <Field id="profile-locale" label="Ngôn ngữ"><select defaultValue={profile.locale} name="locale"><option value="vi-VN">Tiếng Việt</option><option value="en-US">English</option></select></Field>
            <Field id="profile-timezone" label="Múi giờ"><select defaultValue={profile.timezone} name="timezone"><option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh</option><option value="UTC">UTC</option></select></Field>
            <ProfileSubmitFeedback failed={Boolean(error)} id="picket-profile-save" label="Lưu hồ sơ" pendingLabel="Đang lưu hồ sơ…" />
          </form>
        </PaperCard>

        <aside className="pf-side-stack">
          <PaperCard className="pf-side-card">
            <SectionHeading title="Bảo mật tài khoản" />
            <div className="pf-security-row"><IconTile icon="shield" tone="mint" /><div><strong>Phiên đăng nhập PicKet</strong><p>Quản lý cách mở khóa trên trình duyệt này.</p></div></div>
            <Button href="/security/pin" variant="secondary" icon="lock">Thiết lập PIN</Button>
          </PaperCard>
          <PaperCard className="pf-side-card pf-tier-card">
            <SectionHeading title="Gói sử dụng" />
            <div className="pf-tier-line"><strong>{entitlements.tier.toUpperCase()}</strong><Badge status={entitlements.tier === "free" ? "neutral" : "success"}>{entitlements.tier === "free" ? "Miễn phí" : "Đang hoạt động"}</Badge></div>
            <p>OCR cloud còn <b>{entitlements.ocrFallbackRemaining}/{entitlements.ocrFallbackDailyLimit}</b> lượt trong 24 giờ.</p>
            <Link href="/billing">Xem quyền lợi gói</Link>
          </PaperCard>
        </aside>
      </div>

      <section className="pf-section" aria-labelledby="pf-manage-heading">
        <div className="pf-section-title"><div><p className="uk-eyebrow">Quản lý</p><h2 id="pf-manage-heading">Lối tắt của bạn</h2></div><p>Mở nhanh các phần bạn dùng thường xuyên.</p></div>
        <PaperCard className="pf-shortcut-card"><LinkGrid items={managementLinks} /></PaperCard>
      </section>

      <section className="pf-section" aria-labelledby="pf-settings-heading">
        <div className="pf-section-title"><div><p className="uk-eyebrow">Cài đặt</p><h2 id="pf-settings-heading">Tùy chỉnh PicKet</h2></div></div>
        <div className="pf-settings-grid">
          <PaperCard className="pf-preferences-card">
            <SectionHeading title="Trải nghiệm tài chính" />
            <form action={updatePreferences} className="pf-form">
              <Field id="profile-persona" label="Nhịp sống"><select defaultValue={profile.persona} name="persona">{personas.map((value) => <option key={value}>{value}</option>)}</select></Field>
              <Field id="profile-goal" label="Mục tiêu"><select defaultValue={profile.goal} name="goal">{goals.map((value) => <option key={value}>{value}</option>)}</select></Field>
              <Field id="profile-currency" label="Tiền tệ chính"><select defaultValue={profile.currencyCode} name="currencyCode"><option>VND</option><option>USD</option></select></Field>
              <label className="pf-balance-option"><input defaultChecked={profile.hideBalance} name="hideBalance" type="checkbox" /><span>Ẩn số tiền trên tổng quan</span></label>
              <ProfileSubmitFeedback failed={Boolean(error)} id="picket-preferences-save" label="Lưu tùy chọn" pendingLabel="Đang lưu tùy chọn…" />
            </form>
          </PaperCard>
          <PaperCard className="pf-appearance-card">
            <SectionHeading title="Giao diện" />
            <p className="pf-card-copy">Chọn cách PicKet hiển thị phù hợp với bạn.</p>
            <AppearanceSetting />
          </PaperCard>
          <PaperCard className="pf-other-settings">
            <SectionHeading title="Tài khoản & trợ giúp" />
            <LinkGrid items={settingLinks} />
          </PaperCard>
        </div>
      </section>

      <section className="pf-section" aria-labelledby="pf-data-heading">
        <div className="pf-section-title"><div><p className="uk-eyebrow">Dữ liệu</p><h2 id="pf-data-heading">Sao lưu và quyền riêng tư</h2></div></div>
        <PaperCard className="pf-data-card">
          <div className="pf-data-copy"><IconTile icon="download" tone="peach" /><div><h3>Quản lý dữ liệu PicKet</h3><p>Tải bản sao, khôi phục dữ liệu hoặc tìm hiểu cách xử lý khi đồng bộ có xung đột.</p></div></div>
          <div className="pf-data-actions"><Button href="/data" icon="download">Sao lưu & dữ liệu</Button><Button href="/sync-conflicts" variant="secondary">Kiểm tra đồng bộ</Button></div>
        </PaperCard>
      </section>
    </div>
  );
}
