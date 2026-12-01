"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function NotificationsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được thông báo" description="Hãy kiểm tra kết nối rồi thử lại. Nhắc việc chưa bị thay đổi." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
