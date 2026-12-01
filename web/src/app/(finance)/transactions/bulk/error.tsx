"use client";

import { Button, ErrorState } from "@/core/ui/kit";

export default function BulkTransactionsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="uk-route-error">
      <ErrorState
        title="Không tải được giao dịch"
        description="Hãy tải lại danh sách trước khi chọn các khoản cần lưu trữ."
        action={
          <div className="uk-error-actions">
            <Button type="button" onClick={reset}>Thử lại</Button>
            <Button href="/transactions" variant="secondary">Về giao dịch</Button>
          </div>
        }
      />
    </div>
  );
}
