"use client";
import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function ProfileError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  void error;
  return <PaperCard className="uk-route-error"><ErrorState title="Chưa tải được hồ sơ" description="Thông tin tài khoản chưa sẵn sàng. Hãy thử lại." action={<Button onClick={reset}>Thử lại</Button>} /></PaperCard>;
}
