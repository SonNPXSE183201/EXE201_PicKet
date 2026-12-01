"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function NewAccountError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không mở được trang thêm ví"
        description="Kết nối có thể bị gián đoạn. Hãy thử tải lại hoặc quay về danh sách ví."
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
