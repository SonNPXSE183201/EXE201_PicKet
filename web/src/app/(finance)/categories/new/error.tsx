"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function NewCategoryError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Không mở được trang tạo danh mục"
        description="Kết nối có thể bị gián đoạn. Hãy thử tải lại hoặc quay về danh sách danh mục."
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
