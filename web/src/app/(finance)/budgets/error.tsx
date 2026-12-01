"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function BudgetsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được túi ngân sách"
        description="Kết nối có thể bị gián đoạn. Hạn mức và giao dịch của bạn vẫn an toàn. Hãy thử tải lại."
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
