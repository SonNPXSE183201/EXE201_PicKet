"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function InsightsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được thống kê" description="Kiểm tra kết nối rồi thử tải số liệu lần nữa." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
