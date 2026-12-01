"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function BillingError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được thông tin gói" description="Thông tin thanh toán chưa sẵn sàng. Đơn hàng hiện có vẫn được giữ nguyên." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
