import Link from "next/link";
import { formatVnd } from "@picket/domain";
import { requireApiSession } from "@/core/auth/require-api-session";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  KpiCard,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
  TableAmount,
  TableIdentity,
  type DataColumn,
} from "@/core/ui/kit";
import { ActionNotice } from "../transactions/action-notice";
import {
  BILL_STATUS_LABELS,
  billStatusTone,
  formatBillDate,
} from "./bill-helpers";
import "./bills.css";

interface PageProps {
  searchParams: Promise<{ error?: string; q?: string; status?: string }>;
}

export default async function BillsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const [{ bills }, query] = await Promise.all([
    api.listBills(accessToken),
    searchParams,
  ]);
  const liveBills = bills.filter((bill) => !bill.deletedAt);
  const q = (query.q ?? "").trim().toLocaleLowerCase("vi");
  const visible = liveBills.filter(
    (bill) =>
      (!q || bill.title.toLocaleLowerCase("vi").includes(q)) &&
      (!query.status || bill.status === query.status),
  );
  const pending = liveBills.filter((bill) => bill.status === "pending").length;
  const overdue = liveBills.filter((bill) => bill.status === "overdue").length;
  const paid = liveBills.filter((bill) => bill.status === "paid").length;
  const dueTotal = liveBills
    .filter((bill) => bill.status === "pending" || bill.status === "overdue")
    .reduce((sum, bill) => sum + bill.amount, 0);

  type BillRow = (typeof liveBills)[number];
  const columns: DataColumn<BillRow>[] = [
    {
      key: "bill",
      label: "Hóa đơn",
      render: (bill) => (
        <Link href={`/bills/${bill.id}`} className="bill-row-link">
          <TableIdentity
            title={bill.title}
            secondary={"Hạn " + formatBillDate(bill.dueAt)}
            icon="receipt"
            tone={bill.status === "overdue" ? "peach" : bill.status === "paid" ? "mint" : "lilac"}
          />
        </Link>
      ),
    },
    {
      key: "status",
      label: "Trạng thái",
      render: (bill) => (
        <Badge status={billStatusTone(bill.status)}>
          {BILL_STATUS_LABELS[bill.status] ?? bill.status}
        </Badge>
      ),
    },
    {
      key: "amount",
      label: "Số tiền",
      align: "right",
      render: (bill) => <TableAmount>{formatVnd(bill.amount)}</TableAmount>,
    },
    {
      key: "actions",
      label: "Thao tác",
      align: "right",
      render: (bill) => (
        <Button href={`/bills/${bill.id}`} variant="secondary" size="sm">
          Chi tiết
        </Button>
      ),
    },
  ];

  return (
    <div className="bills-page">
      <PageHeader
        eyebrow="Quản lý"
        title="Kỳ thanh toán"
        subtitle="Theo dõi hóa đơn cần trả, ngày đến hạn và trạng thái thanh toán."
        actions={
          <Button href="/bills/new" icon="plus">
            Thêm kỳ thanh toán
          </Button>
        }
      />
      {query.error ? (
        <Notice tone="danger" title="Chưa lưu được hóa đơn">
          Tải lại danh sách để lấy dữ liệu mới nhất rồi thử lại.
        </Notice>
      ) : null}
      <ActionNotice />
      <section className="bills-kpis" aria-label="Tổng quan kỳ thanh toán">
        <KpiCard label="Cần thanh toán" value={pending + overdue + " hóa đơn"} helper="Đang chờ hoặc quá hạn" icon="receipt" tone="peach" />
        <KpiCard label="Quá hạn" value={overdue + " hóa đơn"} helper="Cần xử lý sớm" icon="alert" tone="lilac" />
        <KpiCard label="Đã thanh toán" value={paid + " hóa đơn"} helper="Đã hoàn tất" icon="check" tone="mint" />
        <KpiCard label="Số tiền còn lại" value={formatVnd(dueTotal)} helper="Chờ thanh toán và quá hạn" icon="wallet" tone="blue" />
      </section>
      <form method="get" role="search" className="bill-filter-form">
        <FilterBar
          search={
            <Field id="bill-search" label="Tìm hóa đơn">
              <input name="q" defaultValue={query.q} placeholder="Tên hóa đơn" />
            </Field>
          }
          filters={
            <Field id="bill-status-filter" label="Trạng thái">
              <select name="status" defaultValue={query.status ?? ""}>
                <option value="">Tất cả trạng thái</option>
                <option value="pending">Chờ thanh toán</option>
                <option value="paid">Đã thanh toán</option>
                <option value="overdue">Quá hạn</option>
                <option value="cancelled">Đã hủy</option>
              </select>
            </Field>
          }
          actions={
            <>
              <Button href="/bills" variant="ghost" size="sm">Xóa lọc</Button>
              <SubmitButton className="uk-button uk-button-secondary uk-button-sm">Áp dụng</SubmitButton>
            </>
          }
        />
      </form>
      <PaperCard className="bill-list-card" serrated>
        <SectionHeading title="Danh sách kỳ thanh toán" />
        <DataTable
          rows={visible}
          columns={columns}
          rowKey={(bill) => bill.id}
          caption="Danh sách kỳ thanh toán"
          empty={
            <EmptyState
              icon="receipt"
              title="Chưa có kỳ thanh toán phù hợp"
              description="Thử đổi bộ lọc hoặc thêm hóa đơn cần theo dõi."
              action={<Button href="/bills/new" icon="plus">Thêm hóa đơn</Button>}
            />
          }
        />
        <p className="bill-list-count" role="status">
          Hiển thị {visible.length} trong {liveBills.length} kỳ thanh toán
        </p>
      </PaperCard>
    </div>
  );
}
