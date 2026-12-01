import Link from "next/link";
import { formatVnd } from "@picket/domain";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadAllTransactions } from "@/core/finance/load-transactions";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Button,
  EmptyState,
  Field,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { createRefund } from "../../../actions";
import { FormattedMoneyField } from "../../formatted-money-field";
import { FeedbackForm } from "../../feedback-form";
import "./../../transactions.css";

export default async function RefundPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { accessToken, api } = await requireApiSession();
  const transactions = await loadAllTransactions(api, accessToken);
  const original = transactions.find((item) => item.id === id);
  const refunded = transactions
    .filter((item) => item.kind === "refund" && item.refundOfTransactionId === id)
    .reduce((sum, item) => sum + item.amount, 0);
  const remaining = Math.max(0, (original?.amount ?? 0) - refunded);
  const { error } = await searchParams;
  const today = new Date().toISOString().slice(0, 10);

  if (!original || original.kind !== "expense") {
    return (
      <div className="tx-page">
        <PageHeader
          title="Không thể hoàn tiền"
          subtitle="Không tìm thấy khoản chi phù hợp hoặc giao dịch không còn hoạt động."
          actions={<Button href="/transactions" variant="secondary">Về giao dịch</Button>}
        />
        <PaperCard>
          <EmptyState
            icon="receipt"
            title="Khoản chi không khả dụng"
            description="Hãy mở một giao dịch chi đang hoạt động để tạo khoản hoàn."
            action={<Button href="/transactions">Mở giao dịch</Button>}
          />
        </PaperCard>
      </div>
    );
  }

  return (
    <div className="tx-page tx-operation-page">
      <PageHeader
        eyebrow="Thao tác giao dịch"
        title="Hoàn tiền"
        subtitle="Tạo khoản hoàn toàn phần hoặc một phần, không vượt quá giao dịch gốc."
        actions={<Button href={"/transactions/" + id} variant="secondary">Về chi tiết</Button>}
      />
      {error ? (
        <Notice tone="danger" title="Chưa tạo được khoản hoàn">
          Kiểm tra số tiền và thử lại sau khi tải lại giao dịch.
        </Notice>
      ) : null}
      <div className="tx-operation-grid">
        <PaperCard className="tx-operation-form-card">
          <SectionHeading title="Thông tin hoàn tiền" />
          <FeedbackForm
            action={createRefund}
            className="tx-operation-form"
            error={Boolean(error)}
            successMessage="Đã tạo khoản hoàn tiền."
            successTarget="/transactions"
          >
            <input name="transactionId" type="hidden" value={original.id} />
            <FormattedMoneyField
              id="refund-amount"
              label="Số tiền hoàn"
              name="amount"
              required
              min={1}
              max={remaining}
              helper={"Còn có thể hoàn: " + formatVnd(remaining)}
            />
            <Field id="refund-date" label="Ngày hoàn">
              <input defaultValue={today} name="occurredAt" required type="date" />
            </Field>
            <Field id="refund-note" label="Lý do hoặc ghi chú">
              <textarea maxLength={1000} name="note" rows={4} />
            </Field>
            <div className="tx-operation-actions">
              <Button href={"/transactions/" + id} variant="secondary">Hủy</Button>
              <SubmitButton
                className="uk-button uk-button-primary"
                disabled={remaining === 0}
                pendingLabel="Đang tạo khoản hoàn…"
              >
                Tạo khoản hoàn
              </SubmitButton>
            </div>
          </FeedbackForm>
        </PaperCard>
        <PaperCard className="tx-operation-preview">
          <SectionHeading title="Giao dịch gốc" />
          <div className="tx-preview-transaction">
            <strong>{original.title}</strong>
            <span>Chi tiêu · {new Date(original.occurredAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
          </div>
          <strong className="tx-preview-amount is-expense">−{formatVnd(original.amount)}</strong>
          <dl>
            <div><dt>Đã hoàn</dt><dd>{formatVnd(refunded)}</dd></div>
            <div><dt>Còn có thể hoàn</dt><dd>{formatVnd(remaining)}</dd></div>
          </dl>
          {remaining === 0 ? (
            <Notice tone="warning">Giao dịch này đã được hoàn đủ.</Notice>
          ) : (
            <p className="tx-operation-tip">Khoản hoàn sẽ được ghi nhận riêng và không thay đổi giao dịch gốc.</p>
          )}
          <Link href="/transactions">Xem tất cả giao dịch</Link>
        </PaperCard>
      </div>
    </div>
  );
}
