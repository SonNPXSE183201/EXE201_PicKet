import { requireApiSession } from "@/core/auth/require-api-session";
import { PaymentPanel } from "@/features/billing/payment-panel";
import { tierOf } from "@/features/billing/billing-plans";
import { AppHandoff } from "./app-handoff";
import { Button, Notice, PageHeader, PaperCard } from "@/core/ui/kit";
import "../billing.css";

const ORDER_ID = /^[a-f0-9-]{36}$/i;

export default async function PaymentReturn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { api, accessToken } = await requireApiSession();
  const { orderId, app } = await searchParams;
  const id = orderId && ORDER_ID.test(orderId) ? orderId : undefined;
  // A checkout started in the mobile app goes back to the app, which re-reads the order itself.
  if (app === "1" && id) return <AppHandoff orderId={id} />;
  const [data, entitlements] = await Promise.all([
    api.paymentCustomer(accessToken, id),
    api.currentEntitlements(accessToken),
  ]);
  return (
    <div className="bill-return">
      <PageHeader eyebrow="Picket Pro" title="Kết quả thanh toán" subtitle="Đang kiểm tra giao dịch với nhà cung cấp." />
      <PaperCard className="bill-return-info">
        <Notice tone="warning">Gói {entitlements.tier !== "free" ? entitlements.tier.toUpperCase() : "của bạn"} sẽ được cập nhật sau khi nhà cung cấp xác nhận.</Notice>
        <p>Không tạo đơn mới nếu giao dịch đang chờ xử lý. Bạn có thể kiểm tra trạng thái bên dưới.</p>
      </PaperCard>
      <PaymentPanel initial={data} tier={tierOf(entitlements.tier)} autoVerifyId={id} showPlans={false} />
      <Button href="/billing" variant="secondary">Về gói của bạn</Button>
    </div>
  );
}
