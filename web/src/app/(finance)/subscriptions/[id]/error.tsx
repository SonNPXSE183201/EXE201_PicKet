"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function SubscriptionDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không tải được khoản định kỳ"
        description="Kết nối có thể bị gián đoạn hoặc khoản định kỳ không tồn tại. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử lại</Button>
            <Button href="/subscriptions" variant="secondary">
              Về danh sách
            </Button>
          </div>
        }
      />
    </section>
  );
}
