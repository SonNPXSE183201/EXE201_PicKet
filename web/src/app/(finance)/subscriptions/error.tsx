"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function SubscriptionsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được giao dịch định kỳ"
        description="Kết nối có thể bị gián đoạn. Lịch thanh toán của bạn vẫn an toàn. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử tải lại</Button>
            <Button href="/dashboard" variant="secondary">
              Về tổng quan
            </Button>
          </div>
        }
      />
    </section>
  );
}
