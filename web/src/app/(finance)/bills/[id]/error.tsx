"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function BillDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="uk-route-error">
      <ErrorState
        title="Không tải được kỳ thanh toán"
        description="Kết nối có thể đang gián đoạn hoặc hóa đơn không tồn tại. Hãy thử lại."
        action={
          <div className="uk-error-actions">
            <Button type="button" onClick={reset}>Thử lại</Button>
            <Button href="/bills" variant="secondary">Về danh sách</Button>
          </div>
        }
      />
    </div>
  );
}
