"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function PlanningError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được kế hoạch tài chính"
        description="Kết nối có thể bị gián đoạn. Kế hoạch tháng của bạn vẫn an toàn. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử tải lại</Button>
            <Button href="/budgets" variant="secondary">
              Về Túi ngân sách
            </Button>
          </div>
        }
      />
    </section>
  );
}
