import Link from "next/link";
import { notFound } from "next/navigation";
import { formatVnd } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  IconTile,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { updateBill } from "../../actions";
import { FeedbackForm } from "../../transactions/feedback-form";
import {
  BILL_STATUS_LABELS,
  billDateValue,
  billDueCountdown,
  billStatusTone,
  formatBillDate,
} from "../bill-helpers";
import { BillArchiveControl, BillEditForm } from "../bills-client";
import "../bills.css";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function BillDetailPage({
  params,
  searchParams,
}: PageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { accessToken, api } = await requireApiSession();
  const { bills } = await api.listBills(accessToken);

  const bill = bills.find((item) => item.id === id && !item.deletedAt);
  if (!bill) notFound();

  const todayYmd = vietnamDate(new Date().toISOString());
  const nextQuickStatus = bill.status === "paid" ? "pending" : "paid";

  return (
    <div className="bills-page">
      <PageHeader
        eyebrow="Kỳ thanh toán"
        title={bill.title}
        subtitle="Xem ngày đến hạn, đánh dấu đã thanh toán hoặc chỉnh sửa thông tin hóa đơn."
        actions={
          <Button href="/bills" variant="secondary" icon="arrowLeft">
            Về danh sách
          </Button>
        }
      />

      {query.error ? (
        <Notice tone="danger" title="Chưa cập nhật được kỳ thanh toán">
          Dữ liệu có thể đã thay đổi. Hãy tải lại trang rồi thử lại.
        </Notice>
      ) : null}

      <PaperCard className="bill-detail-hero" serrated ariaLabel="Tổng quan kỳ thanh toán">
        <div className="bill-detail-hero-main">
          <div className="bill-detail-hero-head">
            <IconTile
              icon="receipt"
              tone={
                bill.status === "overdue"
                  ? "peach"
                  : bill.status === "paid"
                    ? "mint"
                    : "lilac"
              }
            />
            <div>
              <p className="bill-hero-label">Hạn thanh toán {formatBillDate(bill.dueAt)}</p>
              <strong className="bill-hero-amount">{formatVnd(bill.amount)}</strong>
            </div>
          </div>

          <div className="bill-hero-badges">
            <Badge status={billStatusTone(bill.status)}>
              {BILL_STATUS_LABELS[bill.status] ?? bill.status}
            </Badge>
            <Badge status="neutral">{billDueCountdown(bill, todayYmd)}</Badge>
            {bill.paidTransactionId ? (
              <Link
                href={`/transactions/${bill.paidTransactionId}`}
                className="bill-tx-link"
              >
                Xem giao dịch thanh toán →
              </Link>
            ) : null}
          </div>
        </div>

        <div className="bill-detail-hero-actions">
          <FeedbackForm
            action={updateBill}
            error={Boolean(query.error)}
            successMessage={
              nextQuickStatus === "paid"
                ? `Đã đánh dấu "${bill.title}" là đã thanh toán.`
                : `Đã chuyển "${bill.title}" về trạng thái chờ thanh toán.`
            }
            successTarget="/bills"
          >
            <input name="id" type="hidden" value={bill.id} />
            <input name="version" type="hidden" value={bill.version} />
            <input name="title" type="hidden" value={bill.title} />
            <input name="amount" type="hidden" value={String(bill.amount)} />
            <input name="dueAt" type="hidden" value={billDateValue(bill.dueAt)} />
            <input name="status" type="hidden" value={nextQuickStatus} />
            <SubmitButton
              className={`uk-button ${nextQuickStatus === "paid" ? "uk-button-primary" : "uk-button-secondary"}`}
              pendingLabel="Đang cập nhật…"
            >
              {nextQuickStatus === "paid"
                ? "Đánh dấu đã thanh toán"
                : "Chuyển về chờ thanh toán"}
            </SubmitButton>
          </FeedbackForm>
        </div>
      </PaperCard>

      <div className="bill-detail-grid">
        <PaperCard className="bill-detail-card" ariaLabel="Chỉnh sửa kỳ thanh toán">
          <SectionHeading title="Chỉnh sửa kỳ thanh toán" />
          <BillEditForm bill={bill} hasError={Boolean(query.error)} />
        </PaperCard>

        <PaperCard className="bill-archive-card" ariaLabel="Lưu trữ kỳ thanh toán">
          <SectionHeading title="Lưu trữ hóa đơn" />
          <BillArchiveControl bill={bill} hasError={Boolean(query.error)} />
        </PaperCard>
      </div>
    </div>
  );
}
