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
import { archiveBill, createBill, updateBill } from "../actions";
import { FormattedMoneyField } from "../transactions/formatted-money-field";
import { FeedbackForm } from "../transactions/feedback-form";
import { ActionNotice } from "../transactions/action-notice";
import "./bills.css";

interface PageProps {
  searchParams: Promise<{ error?: string; q?: string; status?: string }>;
}
const dateValue = (value: string) => value.slice(0, 10);
const statusName: Record<string, string> = {
  pending: "Chờ thanh toán",
  paid: "Đã thanh toán",
  overdue: "Quá hạn",
  cancelled: "Đã hủy",
};
const statusTone = (status: string) => {
  if (status === "paid") return "success" as const;
  if (status === "overdue") return "danger" as const;
  if (status === "pending") return "warning" as const;
  return "neutral" as const;
};

export default async function BillsPage({ searchParams }: PageProps) {
  const { accessToken, api } = await requireApiSession();
  const { bills } = await api.listBills(accessToken);
  const query = await searchParams;
  const q = (query.q ?? "").trim().toLocaleLowerCase("vi");
  const visible = bills.filter(
    (bill) =>
      (!q || bill.title.toLocaleLowerCase("vi").includes(q)) &&
      (!query.status || bill.status === query.status),
  );
  const pending = bills.filter((bill) => bill.status === "pending").length;
  const overdue = bills.filter((bill) => bill.status === "overdue").length;
  const paid = bills.filter((bill) => bill.status === "paid").length;
  const dueTotal = bills
    .filter((bill) => bill.status === "pending" || bill.status === "overdue")
    .reduce((sum, bill) => sum + bill.amount, 0);
  type BillRow = (typeof bills)[number];
  const columns: DataColumn<BillRow>[] = [
    {
      key: "bill",
      label: "Hóa đơn",
      render: (bill) => (
        <TableIdentity
          title={bill.title}
          secondary={"Hạn " + dateValue(bill.dueAt)}
          icon="receipt"
          tone={bill.status === "overdue" ? "peach" : "lilac"}
        />
      ),
    },
    {
      key: "status",
      label: "Trạng thái",
      render: (bill) => <Badge status={statusTone(bill.status)}>{statusName[bill.status] ?? bill.status}</Badge>,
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
      render: (bill) => (
        <details className="bill-edit-details">
          <summary>Chỉnh sửa</summary>
          <FeedbackForm
            action={updateBill}
            className="bill-edit-form"
            error={Boolean(query.error)}
            successMessage="Đã cập nhật kỳ thanh toán."
            successTarget="/bills"
          >
            <input name="id" type="hidden" value={bill.id} />
            <input name="version" type="hidden" value={bill.version} />
            <Field id={"bill-title-" + bill.id} label="Tên hóa đơn">
              <input defaultValue={bill.title} name="title" required maxLength={160} />
            </Field>
            <FormattedMoneyField
              id={"bill-amount-" + bill.id}
              label="Số tiền"
              name="amount"
              defaultValue={bill.amount}
              required
              min={1}
              max={9_000_000_000_000}
            />
            <Field id={"bill-due-" + bill.id} label="Ngày đến hạn">
              <input defaultValue={dateValue(bill.dueAt)} name="dueAt" required type="date" />
            </Field>
            <Field id={"bill-status-" + bill.id} label="Trạng thái">
              <select defaultValue={bill.status} name="status">
                <option value="pending">Chờ thanh toán</option>
                <option value="paid">Đã thanh toán</option>
                <option value="overdue">Quá hạn</option>
                <option value="cancelled">Đã hủy</option>
              </select>
            </Field>
            <SubmitButton className="uk-button uk-button-secondary uk-button-sm">
              Lưu thay đổi
            </SubmitButton>
          </FeedbackForm>
          <FeedbackForm
            action={archiveBill}
            className="bill-archive-form"
            error={Boolean(query.error)}
            successMessage="Đã lưu trữ hóa đơn."
            successTarget="/bills"
          >
            <input name="id" type="hidden" value={bill.id} />
            <input name="version" type="hidden" value={bill.version} />
            <SubmitButton className="uk-button uk-button-danger uk-button-sm">
              Lưu trữ hóa đơn
            </SubmitButton>
          </FeedbackForm>
        </details>
      ),
    },
  ];

  return (
    <div className="bills-page">
      <PageHeader
        eyebrow="Quản lý"
        title="Kỳ thanh toán"
        subtitle="Theo dõi hóa đơn cần trả, ngày đến hạn và trạng thái thanh toán."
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
      <section className="bill-create-layout" id="new-bill">
        <PaperCard className="bill-create-card">
          <SectionHeading title="Thêm kỳ thanh toán" />
          <p>Nhập số tiền và ngày đến hạn để theo dõi khoản cần trả.</p>
          <FeedbackForm
            action={createBill}
            className="bill-create-form"
            error={Boolean(query.error)}
            successMessage="Đã tạo kỳ thanh toán."
            successTarget="/bills"
          >
            <Field id="new-bill-title" label="Tên hóa đơn">
              <input name="title" required maxLength={160} />
            </Field>
            <FormattedMoneyField id="new-bill-amount" label="Số tiền" name="amount" required min={1} max={9_000_000_000_000} />
            <Field id="new-bill-due" label="Ngày đến hạn">
              <input name="dueAt" required type="date" />
            </Field>
            <SubmitButton className="uk-button uk-button-primary" pendingLabel="Đang tạo…">
              Tạo hóa đơn
            </SubmitButton>
          </FeedbackForm>
        </PaperCard>
        <PaperCard className="bill-create-aside">
          <SectionHeading title="Theo dõi rõ ràng" />
          <p>Cập nhật trạng thái sau khi thanh toán để số tiền còn lại luôn chính xác.</p>
          <Badge status="warning">{pending + overdue} khoản đang mở</Badge>
        </PaperCard>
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
              action={<Button href="#new-bill">Thêm hóa đơn</Button>}
            />
          }
        />
        <p className="bill-list-count" role="status">
          Hiển thị {visible.length} trong {bills.length} kỳ thanh toán
        </p>
      </PaperCard>
    </div>
  );
}
