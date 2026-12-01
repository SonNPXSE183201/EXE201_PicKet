"use client";

import { Button, ErrorState, PaperCard } from "@/core/ui/kit";

export default function WeeklyStoryError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PaperCard className="uk-route-error">
      <ErrorState
        title="Chưa tải được tổng kết tuần"
        description="Kiểm tra kết nối rồi thử tải lại dữ liệu tuần này."
        action={<Button onClick={reset}>Thử lại</Button>}
      />
    </PaperCard>
  );
}
