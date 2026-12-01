"use client";

import { useEffect } from "react";
import { Button, ErrorState } from "@/core/ui/kit";
import { feedbackStorageKey } from "./feedback-form";

export default function TransactionsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(feedbackStorageKey);
    } catch {
      // Feedback is best-effort when browser storage is unavailable.
    }
  }, []);

  return (
    <div className="uk-route-error">
      <ErrorState
        title="Không tải được giao dịch"
        description="Có thể kết nối đang gián đoạn. Hãy thử tải lại danh sách."
        action={
          <div className="uk-error-actions">
            <Button type="button" onClick={reset}>Thử lại</Button>
            <Button href="/dashboard" variant="secondary">Về tổng quan</Button>
          </div>
        }
      />
    </div>
  );
}
