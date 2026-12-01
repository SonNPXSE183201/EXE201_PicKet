"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function CategoryDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không tải được chi tiết danh mục"
        description="Kết nối có thể bị gián đoạn hoặc danh mục không tồn tại. Hãy thử tải lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử lại</Button>
            <Button href="/categories" variant="secondary">
              Về danh mục
            </Button>
          </div>
        }
      />
    </section>
  );
}
