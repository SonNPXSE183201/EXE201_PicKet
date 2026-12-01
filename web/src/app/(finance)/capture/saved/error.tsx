"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function CaptureSavedError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa hiển thị được hóa đơn vừa lưu"
        description="Hóa đơn của bạn vẫn an toàn trong kho lưu trữ. Hãy thử tải lại hoặc mở danh sách hóa đơn."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử lại</Button>
            <Button href="/receipts" variant="secondary">
              Về kho hoá đơn
            </Button>
          </div>
        }
      />
    </section>
  );
}
