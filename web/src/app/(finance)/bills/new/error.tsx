"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function NewBillError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="uk-route-error">
      <ErrorState
        title="Không mở được trang thêm kỳ thanh toán"
        description="Kết nối có thể đang gián đoạn. Hãy thử lại hoặc quay về danh sách."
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
