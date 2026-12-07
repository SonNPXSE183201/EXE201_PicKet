import { requireApiSession } from "@/core/auth/require-api-session";
import { Badge, Button, PageHeader, PaperCard, ProgressBar, SectionHeading } from "@/core/ui/kit";
import { PaymentPanel } from "@/features/billing/payment-panel";
import { TIER_NAMES, tierOf } from "@/features/billing/billing-plans";
import "./billing.css";

export default async function BillingPage() {
  const { api, accessToken } = await requireApiSession();
  const [entitlements, payments] = await Promise.all([api.currentEntitlements(accessToken), api.paymentCustomer(accessToken)]);
  const tier = tierOf(entitlements.tier);
  const limit = entitlements.ocrAiMonthlyLimit;
  const used = entitlements.ocrAiUsed;

  return (
    <div className="bill-page">
      <PageHeader eyebrow="Gói dịch vụ" title="Picket Pro" subtitle="Gói nâng cấp tùy chọn cho nhu cầu quản lý nhiều hơn." />
      <PaperCard className="billing-current bill-current-card">
        <span className="billing-current-icon" aria-hidden="true"><span>✦</span></span>
        <div className="bill-current-copy">
          <div className="bill-current-title"><SectionHeading title={`Gói hiện tại: ${TIER_NAMES[tier]}`} /><Badge status={tier === "free" ? "neutral" : "success"}>{tier === "free" ? "Miễn phí" : "Đang hoạt động"}</Badge></div>
          {tier === "free" ? <p>Quét hóa đơn trên điện thoại không giới hạn.</p> : limit !== undefined && entitlements.ocrAiRemaining !== undefined && <p>Còn <strong>{entitlements.ocrAiRemaining}/{limit}</strong> lượt Gemini trong tháng này.</p>}
          {tier !== "free" && used !== undefined && limit !== undefined && limit > 0 && <ProgressBar value={used} max={limit} label="Lượt Gemini đã dùng trong tháng" tone="lilac" />}
        </div>
        <a className="payment-chip-link" href="https://play.google.com/store/account/subscriptions" target="_blank" rel="noopener noreferrer">Quản lý thanh toán</a>
      </PaperCard>
      <div className="bill-payment-panel"><PaymentPanel initial={payments} tier={tier} /></div>
      <div className="bill-pin-link"><p>Bảo vệ PicKet trên trình duyệt cá nhân bằng PIN.</p><Button href="/security/pin" variant="secondary" icon="lock">Thiết lập PIN</Button></div>
    </div>
  );
}
