import Link from "next/link";
import { notFound } from "next/navigation";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadTransactionById } from "@/core/finance/load-window";
import { vietnamDate } from "@/core/finance/overview";
import { SubmitButton } from "@/core/ui/submit-button";
import { transactionDateTimeLabel } from "../transaction-helpers";
import {
  Badge,
  Button,
  Field,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { updateTransaction, archiveTransaction } from "../../actions";
import { FormattedMoneyField } from "../formatted-money-field";
import { FeedbackForm } from "../feedback-form";
import "./../transactions.css";

const kindLabel: Record<string, string> = {
  income: "Thu nhập",
  expense: "Chi tiêu",
  transfer: "Chuyển tiền",
  refund: "Hoàn tiền",
};

export default async function TransactionDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { api, accessToken } = await requireApiSession();
  const [row, { accounts }, { categories }] = await Promise.all([
    loadTransactionById(api, accessToken, id),
    api.listAccounts(accessToken),
    api.listCategories(accessToken),
  ]);
  if (!row) notFound();
  const wallet = accounts.find((account) => account.id === row.accountId);
  const destination = accounts.find(
    (account) => account.id === row.destinationAccountId,
  );
  const currency = wallet?.currencyCode ?? "VND";
  const amount = new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
  }).format(row.amount);
  const sign =
    row.kind === "income" || row.kind === "refund"
      ? "+"
      : row.kind === "expense"
        ? "−"
        : "";
  const category = categories.find((item) => item.id === row.categoryId);

  return (
    <div className="tx-page tx-detail-page">
      <PageHeader
        eyebrow={vietnamDate(row.occurredAt).split("-").reverse().join("/")}
        title="Chi tiết giao dịch"
        subtitle="Thông tin khoản thu chi và các thao tác liên quan."
        actions={<Button href="/transactions" variant="secondary">Về giao dịch</Button>}
      />
      {query.error ? (
        <Notice tone="danger" title="Chưa lưu được thay đổi">
          Tải lại trang để lấy dữ liệu mới nhất rồi thử lại.
        </Notice>
      ) : null}

      <div className="tx-detail-grid">
        <PaperCard className="tx-detail-summary" serrated>
          <div className="tx-detail-title-row">
            <span className="tx-detail-icon" aria-hidden="true">
              {row.kind === "income" ? "↗" : row.kind === "expense" ? "↘" : row.kind === "refund" ? "↩" : "⇄"}
            </span>
            <div>
              <Badge status={row.kind === "income" || row.kind === "refund" ? "success" : "neutral"}>
                {kindLabel[row.kind]}
              </Badge>
              <h2>{row.title}</h2>
            </div>
          </div>
          <strong className={"tx-detail-amount " + (row.kind === "expense" ? "is-expense" : row.kind === "income" || row.kind === "refund" ? "is-income" : "")}>
            {sign}{amount}
          </strong>
          <dl className="tx-detail-meta">
            <div><dt>Danh mục</dt><dd>{category?.name ?? "Chưa phân loại"}</dd></div>
            <div><dt>Ví</dt><dd>{wallet?.name ?? "Ví đã lưu trữ"}</dd></div>
            {destination ? <div><dt>Đến ví</dt><dd>{destination.name}</dd></div> : null}
            <div><dt>Thời gian</dt><dd>{transactionDateTimeLabel(row.occurredAt)}</dd></div>
            <div><dt>Ghi chú</dt><dd>{row.note || "Chưa có ghi chú."}</dd></div>
            <div><dt>Mã giao dịch</dt><dd>{row.id}</dd></div>
          </dl>

          {row.refundOfTransactionId ? (
            <Link className="tx-related-link" href={"/transactions/" + row.refundOfTransactionId}>
              Xem giao dịch gốc
            </Link>
          ) : null}
          {row.kind === "expense" || row.kind === "income" ? (
            <div className="tx-detail-actions">
              <Button href={"/transactions/" + id + "/splits"} variant="secondary" icon="grid">Chia danh mục</Button>
              {row.kind === "expense" ? (
                <Button href={"/transactions/" + id + "/refund"} variant="secondary" icon="transfer">Tạo hoàn tiền</Button>
              ) : null}
            </div>
          ) : null}
        </PaperCard>

        {(row.kind === "expense" || row.kind === "income") ? (
          <PaperCard className="tx-detail-edit">
            <SectionHeading title="Chỉnh sửa giao dịch" />
            <FeedbackForm
              action={updateTransaction}
              className="tx-edit-form"
              error={Boolean(query.error)}
              successMessage="Đã cập nhật giao dịch."
              successTarget="/transactions"
            >
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="version" value={row.version} />
              <input type="hidden" name="kind" value={row.kind} />
              <Field id="detail-title" label="Nội dung">
                <input name="title" defaultValue={row.title} required maxLength={160} />
              </Field>
              <FormattedMoneyField id="detail-amount" label="Số tiền" name="amount" defaultValue={row.amount} required min={1} max={9_000_000_000_000} />
              <Field id="detail-account" label="Ví thanh toán">
                <select name="accountId" defaultValue={row.accountId}>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </Field>
              <Field id="detail-category" label="Danh mục">
                <select name="categoryId" defaultValue={row.categoryId ?? ""}>
                  <option value="">Chưa phân loại</option>
                  {categories
                    .filter((item) => item.kind === row.kind || item.kind === "both")
                    .map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                </select>
              </Field>
              <Field id="detail-date" label="Ngày giao dịch">
                <input type="date" name="occurredAt" defaultValue={vietnamDate(row.occurredAt)} required />
              </Field>
              <Field id="detail-note" label="Ghi chú">
                <textarea name="note" defaultValue={row.note} maxLength={1000} rows={3} />
              </Field>
              <SubmitButton className="uk-button uk-button-primary" pendingLabel="Đang lưu…">
                Lưu thay đổi
              </SubmitButton>
            </FeedbackForm>
          </PaperCard>
        ) : null}
      </div>

      <PaperCard className="tx-archive-card">
        <SectionHeading title="Lưu trữ giao dịch" />
        <p>Giao dịch đã lưu trữ sẽ không còn được tính vào số dư và thống kê.</p>
        <details>
          <summary>Xem trước khi lưu trữ</summary>
          <FeedbackForm
            action={archiveTransaction}
            error={Boolean(query.error)}
            successMessage="Đã lưu trữ giao dịch."
            successTarget="/transactions"
          >
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="version" value={row.version} />
            <SubmitButton className="uk-button uk-button-danger uk-button-sm">
              Xác nhận lưu trữ
            </SubmitButton>
          </FeedbackForm>
        </details>
      </PaperCard>
    </div>
  );
}
