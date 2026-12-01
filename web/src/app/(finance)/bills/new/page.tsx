import { requireApiSession } from "@/core/auth/require-api-session";
import { vietnamDate } from "@/core/finance/overview";
import { SubmitButton } from "@/core/ui/submit-button";
import {
  Badge,
  Button,
  Field,
  IconTile,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { createBill } from "../../actions";
import { FeedbackForm } from "../../transactions/feedback-form";
import { FormattedMoneyField } from "../../transactions/formatted-money-field";
import "../bills.css";

interface PageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function NewBillPage({ searchParams }: PageProps) {
  const [, query] = await Promise.all([requireApiSession(), searchParams]);
  const todayYmd = vietnamDate(new Date().toISOString());

  return (
    <div className="bills-page">
      <PageHeader
        eyebrow="Kỳ thanh toán"
        title="Thêm kỳ thanh toán"
        subtitle="Nhập số tiền và ngày đến hạn để PicKet nhắc bạn trước khi quá hạn."
        actions={
          <Button href="/bills" variant="secondary" icon="arrowLeft">
            Về danh sách
          </Button>
        }
      />

      {query.error ? (
        <Notice tone="danger" title="Chưa tạo được kỳ thanh toán">
          Vui lòng kiểm tra lại thông tin rồi thử lại.
        </Notice>
      ) : null}

      <div className="bill-new-layout">
        <PaperCard className="bill-detail-card" ariaLabel="Biểu mẫu thêm kỳ thanh toán">
          <div className="bill-card-head">
            <IconTile icon="receipt" tone="peach" />
            <div>
              <h2>Thông tin hóa đơn</h2>
              <p>Theo dõi tiền điện, nước, thẻ tín dụng hoặc các khoản cần trả theo kỳ.</p>
            </div>
          </div>

          <FeedbackForm
            action={createBill}
            className="bill-detail-form"
            error={Boolean(query.error)}
            successMessage="Đã tạo kỳ thanh toán."
            successTarget="/bills"
          >
            <div className="bill-detail-form-grid">
              <Field id="new-bill-title" label="Tên hóa đơn">
                <input
                  name="title"
                  required
                  maxLength={160}
                  placeholder="Ví dụ: Tiền điện tháng 12, Học phí"
                />
              </Field>
              <FormattedMoneyField
                id="new-bill-amount"
                label="Số tiền"
                name="amount"
                required
                min={1}
                max={9_000_000_000_000}
                helper="Chỉ nhập số không âm, tự động phân cách hàng nghìn."
              />
              <Field id="new-bill-due" label="Ngày đến hạn">
                <input
                  name="dueAt"
                  required
                  type="date"
                  defaultValue={todayYmd}
                />
              </Field>
            </div>

            <div className="bill-detail-form-actions">
              <Button href="/bills" variant="secondary">
                Huỷ
              </Button>
              <SubmitButton
                className="uk-button uk-button-primary"
                pendingLabel="Đang tạo…"
              >
                Tạo kỳ thanh toán
              </SubmitButton>
            </div>
          </FeedbackForm>
        </PaperCard>

        <PaperCard className="bill-create-aside" serrated ariaLabel="Mẹo theo dõi hóa đơn">
          <SectionHeading title="Theo dõi rõ ràng" />
          <p>
            Sau khi thanh toán xong, mở chi tiết hóa đơn để đánh dấu đã thanh toán chỉ với một chạm.
          </p>
          <Badge status="warning">Tự động cảnh báo khi đến hạn</Badge>
        </PaperCard>
      </div>
    </div>
  );
}
