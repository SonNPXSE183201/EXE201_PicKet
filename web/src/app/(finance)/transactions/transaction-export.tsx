"use client";

import type { Transaction } from "@picket/domain";
import { Button } from "@/core/ui/kit";

function csvCell(value: string | number) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

export function TransactionExport({
  rows,
  categories,
  accounts,
}: {
  rows: Transaction[];
  categories: Record<string, string>;
  accounts: Record<string, string>;
}) {
  function download() {
    const headings = ["Nội dung", "Loại", "Danh mục", "Ví", "Ngày", "Số tiền", "Ghi chú"];
    const kinds: Record<Transaction["kind"], string> = {
      income: "Thu nhập",
      expense: "Chi tiêu",
      transfer: "Chuyển tiền",
      refund: "Hoàn tiền",
    };
    const records = rows.map((row) => [
      row.title,
      kinds[row.kind],
      row.categoryId ? categories[row.categoryId] ?? "" : "",
      accounts[row.accountId] ?? "",
      new Date(row.occurredAt).toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      }),
      row.amount,
      row.note ?? "",
    ]);
    const csv = "\uFEFF" + [headings, ...records].map((record) => record.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "picket-giao-dich.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      icon="download"
      onClick={download}
      disabled={rows.length === 0}
      title="Tải các giao dịch đang hiển thị thành CSV"
    >
      Xuất dữ liệu
    </Button>
  );
}
