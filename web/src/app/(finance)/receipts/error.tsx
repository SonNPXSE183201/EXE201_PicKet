"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function ReceiptsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="uk-route-error">
      <ErrorState
        title="Không tải được hóa đơn"
        description="Có thể kết nối đang gián đoạn. Hãy thử tải lại danh sách."
        action={
          <div className="uk-error-actions">
            <Button type="button" onClick={reset}>Thử lại</Button>
            <Button href="/dashboard" variant="secondary">Về tổng quan</Button>
          </div>
        }
      />
    </div>
  );
}
