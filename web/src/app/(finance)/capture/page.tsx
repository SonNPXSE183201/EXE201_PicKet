import { requireApiSession } from "@/core/auth/require-api-session";
import { Button, PageHeader } from "@/core/ui/kit";
import { CaptureForm } from "./capture-form";
import { vietnamDate } from "@/core/finance/overview";
import "./capture.css";
export default async function CapturePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { api, accessToken, claims } = await requireApiSession();
  const plan = await api.currentEntitlements(accessToken).catch(() => null);
  const { date } = await searchParams;
  const initialDate =
    date &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
      ? date
      : vietnamDate(new Date().toISOString());
  return (
    <div className="capture-page">
      <PageHeader
        eyebrow="Hóa đơn & chứng từ"
        title="Lưu hóa đơn"
        subtitle="Chụp hoặc chọn ảnh, kiểm tra nội dung rồi lưu vào bộ sưu tập riêng của bạn."
        actions={<Button href="/receipts" variant="secondary">Về hóa đơn</Button>}
      />
      <CaptureForm owner={String(claims.sub)} initialDate={initialDate}
        initialQuota={plan && plan.tier !== "free" ? { remaining: plan.ocrAiRemaining ?? 0, limit: plan.ocrAiMonthlyLimit ?? 0 } : null} />
    </div>
  );
}
