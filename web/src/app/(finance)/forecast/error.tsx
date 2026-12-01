"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function ForecastRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không tải được dự báo cuối tháng"
        description="Kết nối có thể bị gián đoạn. Ghi chép của bạn vẫn an toàn. Hãy thử tải lại."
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
