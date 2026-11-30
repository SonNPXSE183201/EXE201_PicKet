import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { Icon } from "@/core/ui/workspace-icon";
import { FinancePageHeader } from "../finance-ui";
import { PaymentPanel } from "@/features/billing/payment-panel";
import { TIER_NAMES, tierOf } from "@/features/billing/billing-plans";

export default async function BillingPage() {
  const { api, accessToken } = await requireApiSession();
  const [entitlements, payments] = await Promise.all([
    api.currentEntitlements(accessToken),
    api.paymentCustomer(accessToken),
  ]);
  const tier = tierOf(entitlements.tier);
  const limit = Math.max(1, entitlements.ocrFallbackDailyLimit);
  return (
    <>
      <FinancePageHeader
        title="Picket Pro"
        description="Gói nâng cấp tuỳ chọn cho nhu cầu quản lý nhiều hơn. Quyền lợi dùng chung với ứng dụng Android."
      />
      <article className="data-panel billing-current">
        <span className="billing-current-icon"><Icon name="sparkle" /></span>
        <div>
          <h2>Gói hiện tại: {TIER_NAMES[tier]}</h2>
          <p>
            Còn <strong>{entitlements.ocrFallbackRemaining}/{entitlements.ocrFallbackDailyLimit}</strong> lượt quét
            cloud trong 24 giờ · đã dùng {entitlements.ocrFallbackUsed} lượt.
          </p>
          <div className="billing-quota" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (entitlements.ocrFallbackRemaining / limit) * 100)}%` }} />
          </div>
        </div>
        <a
          className="payment-chip-link"
          href="https://play.google.com/store/account/subscriptions"
          target="_blank"
          rel="noopener noreferrer"
        >
          Quản lý thuê bao Google Play
        </a>
      </article>
      <PaymentPanel initial={payments} tier={tier} />
      <p>
        <Link href="/security/pin">Thiết lập PIN cho trình duyệt này</Link>
      </p>
    </>
  );
}
