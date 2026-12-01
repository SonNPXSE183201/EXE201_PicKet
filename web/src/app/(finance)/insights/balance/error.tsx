"use client";

import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function BalanceObservationsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PaperCard className="uk-route-error">
      <ErrorState
        title="Chưa tải được lịch sử số dư"
        description="Kiểm tra kết nối rồi thử tải lại số liệu quan sát số dư."
        action={<Button onClick={reset}>Thử lại</Button>}
      />
    </PaperCard>
  );
}
