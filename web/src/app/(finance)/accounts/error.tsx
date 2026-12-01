"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function AccountsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được danh sách ví"
        description="Kết nối có thể bị gián đoạn. Số dư và các ví của bạn vẫn an toàn. Hãy thử tải lại."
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
