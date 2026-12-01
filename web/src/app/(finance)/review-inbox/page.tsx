import type { Transaction } from "@picket/domain";
import Link from "next/link";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadAllTransactions } from "@/core/finance/load-transactions";
import { vietnamDate } from "@/core/finance/overview";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  KpiCard,
  PageHeader,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
} from "@/core/ui/kit";
import { createClient } from "@/core/supabase/server";
import "./review-inbox.css";

type ReviewReceipt = { id: string; merchant: string | null; status: string };
type DuplicateGroup = { id: string; title: string; rows: Transaction[] };

export default async function ReviewInboxPage() {
  const { api, accessToken } = await requireApiSession();
  const client = await createClient();
  const [rows, receipts] = await Promise.all([
    loadAllTransactions(api, accessToken),
    client
      .from("receipts")
      .select("id,merchant,status")
      .eq("review_required", true)
      .is("archived_at", null),
  ]);
  if (receipts.error) {
    throw new Error("Chưa tải được hóa đơn cần kiểm tra.");
  }
  const receiptRows = (receipts.data ?? []) as ReviewReceipt[];
  const uncategorized = rows.filter(
    (row) => !row.deletedAt && row.kind === "expense" && !row.categoryId,
  );
  const groups = new Map<string, Transaction[]>();
  for (const row of rows.filter((item) => !item.deletedAt && item.kind === "expense")) {
    const key = [
      row.accountId,
      row.amount,
      row.occurredAt.slice(0, 10),
      row.title.trim().toLowerCase(),
    ].join("|");
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const duplicates: DuplicateGroup[] = [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group, index) => ({
      id: group[0].id + "-" + index,
      title: group[0].title,
      rows: group,
    }));
  const receiptColumns: DataColumn<ReviewReceipt>[] = [
    {
      key: "receipt",
      label: "Hóa đơn",
      render: (row) => (
        <TableIdentity
          title={row.merchant || "Hóa đơn chưa có tên"}
          secondary="Cần đối chiếu ảnh và thông tin OCR"
          icon="receipt"
          tone="peach"
        />
      ),
    },
    {
      key: "status",
      label: "Trạng thái",
      render: () => <Badge status="warning">Cần kiểm tra</Badge>,
    },
    {
      key: "open",
      label: "Thao tác",
      render: (row) => <Link href={"/receipts/" + row.id}>Mở hóa đơn</Link>,
    },
  ];
  const transactionColumns: DataColumn<Transaction>[] = [
    {
      key: "transaction",
      label: "Giao dịch",
      render: (row) => (
        <TableIdentity
          title={row.title}
          secondary={vietnamDate(row.occurredAt).split("-").reverse().join("/")}
          icon="receipt"
          tone="lilac"
        />
      ),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (row) => <TableAmount tone="expense">{row.amount.toLocaleString("vi-VN")} đ</TableAmount>,
    },
    {
      key: "open",
      label: "Thao tác",
      render: (row) => <Link href={"/transactions/" + row.id}>Phân loại</Link>,
    },
  ];
  const duplicateColumns: DataColumn<DuplicateGroup>[] = [
    {
      key: "group",
      label: "Nhóm giao dịch",
      render: (group) => (
        <TableIdentity
          title={group.title}
          secondary={group.rows.length + " khoản cùng số tiền và ngày"}
          icon="alert"
          tone="peach"
        />
      ),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (group) => <TableAmount>{group.rows[0].amount.toLocaleString("vi-VN")} đ</TableAmount>,
    },
    {
      key: "open",
      label: "Xem giao dịch",
      render: (group) => (
        <div className="review-duplicate-links">
          {group.rows.map((row) => (
            <Link key={row.id} href={"/transactions/" + row.id}>
              Mở khoản {vietnamDate(row.occurredAt).slice(8, 10)}
            </Link>
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="review-page">
      <PageHeader
        eyebrow="Hộp rà soát"
        title="Cần kiểm tra"
        subtitle="Xem lại hóa đơn nhận diện, các khoản chưa phân loại và giao dịch nghi trùng."
      />
      <section className="review-kpis" aria-label="Tổng quan cần kiểm tra">
        <KpiCard label="Hóa đơn cần xem" value={receiptRows.length + " hóa đơn"} helper="Đối chiếu thông tin OCR" icon="receipt" tone="peach" />
        <KpiCard label="Chưa phân loại" value={uncategorized.length + " khoản"} helper="Khoản chi thiếu danh mục" icon="grid" tone="lilac" />
        <KpiCard label="Có thể trùng" value={duplicates.length + " nhóm"} helper="Gợi ý để bạn tự kiểm tra" icon="alert" tone="blue" />
        <KpiCard label="Đã kiểm tra" value={rows.filter((row) => !row.deletedAt).length + " giao dịch"} helper="Trong lịch sử hiện có" icon="check" tone="mint" />
      </section>
      <div className="review-grid">
        <PaperCard className="review-section">
          <SectionHeading title="Hóa đơn cần xem lại" href="/receipts" actionLabel="Tất cả" />
          <DataTable
            rows={receiptRows}
            columns={receiptColumns}
            rowKey={(row) => row.id}
            caption="Hóa đơn cần xem lại"
            empty={
              <EmptyState
                icon="check"
                title="Không có hóa đơn cần xem lại"
                description="Hóa đơn mới được nhận diện sẽ xuất hiện ở đây."
                action={<Button href="/receipts" variant="secondary">Mở kho hóa đơn</Button>}
              />
            }
          />
        </PaperCard>
        <PaperCard className="review-section">
          <SectionHeading title="Khoản chi chưa phân loại" href="/transactions" actionLabel="Tất cả" />
          <DataTable
            rows={uncategorized}
            columns={transactionColumns}
            rowKey={(row) => row.id}
            caption="Khoản chi chưa phân loại"
            empty={
              <EmptyState
                icon="grid"
                title="Các khoản chi đã được phân loại"
                description="Khoản chi mới chưa có danh mục sẽ xuất hiện tại đây."
              />
            }
          />
        </PaperCard>
        <PaperCard className="review-section review-duplicates">
          <SectionHeading title="Giao dịch có thể trùng" />
          <p className="review-explanation">
            Đây chỉ là gợi ý để kiểm tra. Các khoản lặp lại hợp lệ có thể giống nhau.
          </p>
          <DataTable
            rows={duplicates}
            columns={duplicateColumns}
            rowKey={(group) => group.id}
            caption="Nhóm giao dịch có thể trùng"
            empty={
              <EmptyState
                icon="check"
                title="Chưa phát hiện nhóm nghi trùng"
                description="Khi có giao dịch cùng ngày, ví và số tiền, nhóm đó sẽ xuất hiện ở đây."
              />
            }
          />
        </PaperCard>
      </div>
    </div>
  );
}
