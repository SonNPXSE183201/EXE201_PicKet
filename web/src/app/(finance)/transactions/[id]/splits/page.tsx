import { formatVnd } from "@picket/domain";
import { requireApiSession } from "@/core/auth/require-api-session";
import { loadTransactionById } from "@/core/finance/load-window";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Button,
  EmptyState,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { setTransactionSplits } from "../../../actions";
import { FormattedMoneyField } from "../../formatted-money-field";
import { FeedbackForm } from "../../feedback-form";
import "./../../transactions.css";

export default async function SplitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { accessToken, api } = await requireApiSession();
  const [transaction, { categories }, { splits }] = await Promise.all([
    loadTransactionById(api, accessToken, id),
    api.listCategories(accessToken),
    api.listTransactionSplits(accessToken, id),
  ]);
  const { error } = await searchParams;

  if (
    !transaction ||
    (transaction.kind !== "expense" && transaction.kind !== "income")
  ) {
    return (
      <div className="tx-page">
        <PageHeader
          title="Không thể chia giao dịch"
          subtitle="Không tìm thấy khoản thu chi phù hợp."
          actions={<Button href="/transactions" variant="secondary">Về giao dịch</Button>}
        />
        <PaperCard>
          <EmptyState
            icon="grid"
            title="Giao dịch không khả dụng"
            description="Chỉ các khoản thu và chi đang hoạt động mới có thể chia danh mục."
            action={<Button href="/transactions">Mở giao dịch</Button>}
          />
        </PaperCard>
      </div>
    );
  }

  const availableCategories = categories.filter(
    (item) => item.kind === transaction.kind || item.kind === "both",
  );
  const existingAmounts = new Map(
    splits.map((item) => [item.categoryId, item.amount]),
  );
  const currentTotal = splits.reduce((sum, item) => sum + item.amount, 0);
  const balanced = splits.length === 0 || currentTotal === transaction.amount;

  return (
    <div className="tx-page tx-operation-page">
      <PageHeader
        eyebrow="Thao tác giao dịch"
        title="Chia danh mục"
        subtitle="Tổng các phần phải bằng chính xác giá trị giao dịch."
        actions={<Button href={"/transactions/" + id} variant="secondary">Về chi tiết</Button>}
      />
      {error ? (
        <Notice tone="danger" title="Chưa lưu được phân bổ">
          Kiểm tra tổng các khoản đã chia và thử lại.
        </Notice>
      ) : null}
      <div className="tx-operation-grid">
        <PaperCard className="tx-operation-form-card">
          <SectionHeading title="Phân bổ số tiền" />
          <FeedbackForm
            action={setTransactionSplits}
            className="tx-operation-form"
            error={Boolean(error)}
            successMessage="Đã lưu phân bổ danh mục."
            successTarget="/transactions"
          >
            <input name="transactionId" type="hidden" value={transaction.id} />
            <input name="transactionAmount" type="hidden" value={transaction.amount} />
            <input name="version" type="hidden" value={transaction.version} />
            {availableCategories.length ? (
              <div className="tx-split-list">
                {availableCategories.map((category) => (
                  <FormattedMoneyField
                    key={category.id}
                    id={"split-" + category.id}
                    label={category.name}
                    name={"split:" + category.id}
                    defaultValue={existingAmounts.get(category.id) ?? ""}
                    min={1}
                    max={transaction.amount}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon="grid"
                title="Chưa có danh mục phù hợp"
                description="Tạo một danh mục phù hợp với loại giao dịch này rồi quay lại."
              />
            )}
            <div className="tx-split-total">
              <span>Đã phân bổ</span>
              <strong>{formatVnd(currentTotal)} / {formatVnd(transaction.amount)}</strong>
            </div>
            {!balanced ? (
              <Notice tone="warning">Tổng hiện tại chưa bằng giá trị giao dịch. Cập nhật các phần trước khi lưu.</Notice>
            ) : null}
            <p className="tx-operation-tip">
              Có thể để trống tất cả để xóa phân bổ. Tối đa 20 danh mục trong một lần lưu.
            </p>
            <div className="tx-operation-actions">
              <Button href={"/transactions/" + id} variant="secondary">Hủy</Button>
              <SubmitButton
                className="uk-button uk-button-primary"
                disabled={availableCategories.length === 0}
                pendingLabel="Đang lưu…"
              >
                Lưu phân bổ
              </SubmitButton>
            </div>
          </FeedbackForm>
        </PaperCard>
        <PaperCard className="tx-operation-preview">
          <SectionHeading title="Giao dịch" />
          <div className="tx-preview-transaction">
            <strong>{transaction.title}</strong>
            <span>{transaction.kind === "income" ? "Thu nhập" : "Chi tiêu"}</span>
          </div>
          <strong className="tx-preview-amount">{formatVnd(transaction.amount)}</strong>
          <p className="tx-operation-tip">
            Phân bổ chỉ thay đổi cách thống kê theo danh mục. Số tiền và ngày giao dịch không đổi.
          </p>
        </PaperCard>
      </div>
    </div>
  );
}
