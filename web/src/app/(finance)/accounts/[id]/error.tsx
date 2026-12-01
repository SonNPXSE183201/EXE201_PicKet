"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function AccountDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không tải được chi tiết ví"
        description="Kết nối có thể bị gián đoạn hoặc ví không còn tồn tại. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử lại</Button>
            <Button href="/accounts" variant="secondary">
              Về danh sách ví
            </Button>
          </div>
        }
      />
    </section>
  );
}
