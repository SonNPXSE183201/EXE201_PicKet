"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function KeepsakesError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được đồ dùng" description="Danh sách đồ dùng chưa sẵn sàng. Hãy thử tải lại." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
