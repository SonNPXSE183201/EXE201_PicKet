"use client";
import { Button, ErrorState } from "@/core/ui/kit";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="uk-card uk-route-error">
      <ErrorState
        title="Chưa tải được dữ liệu"
        description="Kết nối hoặc phiên đăng nhập có thể bị gián đoạn. Những thay đổi đã lưu không bị xóa. Kiểm tra mạng rồi thử lại."
        action={
          <div className="uk-error-actions">
            <Button onClick={reset}>Thử tải lại</Button>
            <Button href="/session" variant="secondary">
              Kiểm tra phiên đăng nhập
            </Button>
          </div>
        }
      />
    </section>
  );
}
