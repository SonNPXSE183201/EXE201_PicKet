import { SubmitButton } from "@/core/ui/submit-button";
import { formatVnd } from "@picket/domain";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError } from "@picket/api-client";
import { requireApiSession } from "@/core/auth/require-api-session";
import { createClient } from "@/core/supabase/server";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";
import { updateReceipt } from "../../actions";
import { FormattedMoneyField } from "../../transactions/formatted-money-field";
import "../receipts.css";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    duplicate?: string;
    error?: string;
    updated?: string;
    saved?: string;
  }>;
}

function dateInput(value: string | null) {
  return value?.slice(0, 10) ?? "";
}

export default async function ReceiptPage({ params, searchParams }: PageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { accessToken, api } = await requireApiSession();
  const { receipt } = await api.getReceipt(accessToken, id).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const supabase = await createClient();
  const signed = await supabase.storage
    .from("picket-media")
    .createSignedUrl(receipt.storagePath, 300);
  const rows = [
    ...receipt.lineItems.map((item) => ({
      name: item.name,
      quantity: String(item.quantity),
      unitPrice: item.unitPrice === null ? "" : String(item.unitPrice),
      total: String(item.total),
    })),
    ...Array.from({
      length: Math.min(3, Math.max(0, 100 - receipt.lineItems.length)),
    }, () => ({
      name: "",
      quantity: "1",
      unitPrice: "",
      total: "",
    })),
  ];

  return (
    <div className="receipt-detail-page">
      <PageHeader
        eyebrow="Kho lưu trữ"
        title="Chi tiết hóa đơn"
        subtitle="Đối chiếu ảnh và thông tin nhận diện trước khi xác nhận."
        actions={
          <>
            <Button href="/receipts" variant="secondary">Về hóa đơn</Button>
            <Badge status={receipt.status === "confirmed" ? "success" : receipt.status === "review_required" ? "warning" : "neutral"}>
              {receipt.status === "confirmed" ? "Đã xác nhận" : receipt.status === "review_required" ? "Cần kiểm tra" : receipt.status}
            </Badge>
          </>
        }
      />
      {query.error ? (
        <Notice tone="danger" title="Chưa lưu được hóa đơn">
          Tải lại hóa đơn để lấy dữ liệu mới nhất rồi thử lại.
        </Notice>
      ) : null}
      {query.updated === "1" || query.saved === "1" ? (
        <Notice tone="success" title="Đã lưu hóa đơn">
          {query.saved === "1"
            ? "Hóa đơn đã được lưu vào kho của bạn."
            : "Kết quả đã được xác nhận và lưu."}
        </Notice>
      ) : null}
      {receipt.status === "review_required" ? (
        <Notice tone="warning" title="Hóa đơn cần kiểm tra">
          Đối chiếu ảnh, tổng tiền và sản phẩm trước khi xác nhận.
        </Notice>
      ) : receipt.status === "confirmed" ? (
        <Notice tone="success" title="Hóa đơn đã được xác nhận">
          Thông tin này đã được lưu vào kho của bạn.
        </Notice>
      ) : null}
      {query.duplicate ? (
        <Notice tone="warning" title="Hóa đơn có thể bị trùng">
          {query.duplicate === "exact_hash"
            ? "Ảnh này trùng hoàn toàn với hóa đơn đã lưu."
            : "Hóa đơn có cùng cửa hàng, ngày mua và tổng tiền với dữ liệu bạn vừa kiểm tra."}
        </Notice>
      ) : null}

      <div className="receipt-detail-grid-new">
        <PaperCard className="receipt-preview-card">
          <SectionHeading title="Ảnh hóa đơn gốc" />
          {signed.data?.signedUrl ? (
            <div className="receipt-preview-art">
              {/* The URL is short-lived and generated from the authenticated user's Storage policy. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="Ảnh hóa đơn" src={signed.data.signedUrl} />
            </div>
          ) : (
            <EmptyState
              icon="receipt"
              title="Không tải được ảnh"
              description="Thông tin nhận diện vẫn có thể được kiểm tra bên dưới."
            />
          )}
          <div className="receipt-preview-meta">
            <span>{receipt.ocrProvider} · {receipt.confidence === null ? "Chưa có độ tin cậy" : "Độ tin cậy " + Math.round(receipt.confidence * 100) + "%"}</span>
            <strong>{receipt.detectedTotal === null ? "Chưa có tổng tiền" : formatVnd(receipt.detectedTotal)}</strong>
          </div>
          <Link className="receipt-back-link" href="/receipts">← Danh sách hóa đơn</Link>
        </PaperCard>

        <PaperCard className="receipt-review-card">
          <SectionHeading title="Thông tin nhận diện" />
          {receipt.confidence !== null ? (
            <div className="receipt-confidence">
              <span>Độ tin cậy OCR</span>
              <strong>{Math.round(receipt.confidence * 100)}%</strong>
            </div>
          ) : null}
          <form action={updateReceipt} className="receipt-review-form-new">
            <input name="receiptId" type="hidden" value={receipt.id} />
            <input name="version" type="hidden" value={receipt.version} />
            <div className="receipt-metadata-new">
              <Field id="receipt-merchant" label="Cửa hàng">
                <input defaultValue={receipt.merchant ?? ""} maxLength={160} name="merchant" />
              </Field>
              <FormattedMoneyField
                id="receipt-total"
                label="Tổng hóa đơn"
                name="detectedTotal"
                defaultValue={receipt.detectedTotal ?? ""}
                min={1}
                max={9_000_000_000_000}
                helper="Để trống nếu hóa đơn chưa có tổng tiền."
              />
              <Field id="receipt-purchased-at" label="Ngày mua">
                <input defaultValue={dateInput(receipt.purchasedAt)} name="purchasedAt" type="date" />
              </Field>
            </div>
            <div className="receipt-lines-heading">
              <SectionHeading title="Chi tiết dòng hàng" />
              <span>Tối đa 100 dòng · 3 dòng trống để thêm mới.</span>
            </div>
            <div className="receipt-line-editors">
              {rows.map((row, index) => (
                <fieldset className="receipt-line-editor-new" key={index}>
                  <legend>Sản phẩm {index + 1}</legend>
                  <Field id={"line-name-" + index} label="Tên sản phẩm">
                    <input defaultValue={row.name} maxLength={200} name={"lineName:" + index} />
                  </Field>
                  <Field id={"line-quantity-" + index} label="Số lượng">
                    <input defaultValue={row.quantity} min="0.000001" name={"lineQuantity:" + index} step="any" type="number" />
                  </Field>
                  <FormattedMoneyField
                    id={"line-unit-price-" + index}
                    label="Đơn giá"
                    name={"lineUnitPrice:" + index}
                    defaultValue={row.unitPrice}
                    min={0}
                    max={9_000_000_000_000}
                  />
                  <FormattedMoneyField
                    id={"line-total-" + index}
                    label="Thành tiền"
                    name={"lineTotal:" + index}
                    defaultValue={row.total}
                    required={Boolean(row.name)}
                    min={1}
                    max={9_000_000_000_000}
                  />
                  {index < receipt.lineItems.length ? (
                    <label className="uk-checkbox receipt-line-delete">
                      <input name={"lineDelete:" + index} type="checkbox" />
                      <span>Xóa dòng này</span>
                    </label>
                  ) : null}
                </fieldset>
              ))}
            </div>
            <div className="receipt-review-actions">
              <Button href="/receipts" variant="secondary">Hủy</Button>
              <SubmitButton className="uk-button uk-button-primary" pendingLabel="Đang lưu…">
                Lưu kết quả kiểm tra
              </SubmitButton>
            </div>
          </form>
        </PaperCard>
      </div>
      {receipt.rawText ? (
        <PaperCard className="receipt-raw-text-new">
          <details>
            <summary>Văn bản OCR gốc</summary>
            <pre>{receipt.rawText}</pre>
          </details>
        </PaperCard>
      ) : null}
    </div>
  );
}
