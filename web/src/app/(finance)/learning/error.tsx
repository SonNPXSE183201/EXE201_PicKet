"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function LearningError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa mở được bài học" description="Tiến độ học vẫn được lưu trên trình duyệt này. Hãy thử mở lại lộ trình." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
