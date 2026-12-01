"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function DataError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  void error;
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được dữ liệu tài khoản" description="Bản sao lưu và cài đặt dữ liệu chưa sẵn sàng. Hãy thử lại." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
