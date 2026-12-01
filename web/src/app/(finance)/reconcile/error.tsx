"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function ReconcileError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được màn hình đối soát"
        description="Kết nối có thể bị gián đoạn. Dữ liệu giao dịch của bạn vẫn an toàn. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử tải lại</Button>
            <Button href="/accounts" variant="secondary">
              Về Ví & tài khoản
            </Button>
          </div>
        }
      />
    </section>
  );
}
