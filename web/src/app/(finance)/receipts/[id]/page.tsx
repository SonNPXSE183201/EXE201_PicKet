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
  IconTile,
  Notice,
  PageHeader,
  PaperCard,
  ProgressBar,
  SectionHeading,
} from "@/core/ui/kit";
import { ReceiptImageViewer } from "../receipt-image-viewer";
import { ReceiptReviewForm } from "../receipt-review-form";
import {
  receiptFileName,
  receiptStatusMeta,
} from "../receipt-status-helpers";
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
  const [{ id }, query, { accessToken, api }] = await Promise.all([
    params,
    searchParams,
    requireApiSession(),
  ]);
  const { receipt } = await api.getReceipt(accessToken, id).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const supabase = await createClient();
  const signed = await supabase.storage
    .from("picket-media")
    .createSignedUrl(receipt.storagePath, 300);

  const meta = receiptStatusMeta(receipt.status);
  const fileName = receiptFileName(receipt.storagePath);
  const rows = [
    ...receipt.lineItems.map((item) => ({
      name: item.name,
      quantity: String(item.quantity),
      unitPrice: item.unitPrice === null ? "" : String(item.unitPrice),
      total: String(item.total),
      persisted: true,
    })),
    ...Array.from(
      {
        length: Math.min(3, Math.max(0, 100 - receipt.lineItems.length)),
      },
      () => ({
        name: "",
        quantity: "1",
        unitPrice: "",
        total: "",
        persisted: false,
      }),
    ),
  ];

  return (
    <div className="receipt-detail-page">
      <PageHeader
        eyebrow={
          receipt.purchasedAt
            ? `Hóa đơn · ${dateInput(receipt.purchasedAt).split("-").reverse().join("/")}`
            : "Kho lưu trữ"
        }
        title={receipt.merchant || "Chi tiết hóa đơn"}
        subtitle="Xem ảnh gốc, theo dõi trạng thái nhận diện và chỉnh sửa thông tin hóa đơn."
        actions={
          <>
            <Button href="/receipts" variant="secondary">
              Về hóa đơn
            </Button>
            {receipt.transactionId ? (
              <Button
                href={`/transactions/${receipt.transactionId}`}
                variant="secondary"
                icon="receipt"
              >
                Mở giao dịch
              </Button>
            ) : null}
            <Badge status={meta.badge}>{meta.label}</Badge>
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
      ) : receipt.status === "processing" ? (
        <PaperCard className="receipt-ocr-banner is-processing">
          <div className="receipt-ocr-banner-head">
            <IconTile icon={meta.icon} tone={meta.tone} />
            <div>
              <h2>{meta.headline}</h2>
              <p>{meta.description}</p>
            </div>
            <Button
              href={`/receipts/${receipt.id}`}
              variant="secondary"
              size="sm"
            >
              Tải lại trạng thái
            </Button>
          </div>
          {meta.stepLabel && meta.progressPercent ? (
            <div className="receipt-ocr-progress">
              <span>{meta.stepLabel}</span>
              <ProgressBar
                value={meta.progressPercent}
                max={100}
                label={meta.stepLabel}
                tone="blue"
              />
            </div>
          ) : null}
        </PaperCard>
      ) : (
        <PaperCard className="receipt-ocr-banner is-failed">
          <div className="receipt-ocr-banner-head">
            <IconTile icon={meta.icon} tone={meta.tone} />
            <div>
              <h2>{meta.headline}</h2>
              <p>{meta.description}</p>
            </div>
            <div className="receipt-ocr-banner-actions">
              <Button href="/capture" icon="camera" size="sm">
                Chụp lại
              </Button>
              <Button href="#receipt-review-form" variant="secondary" size="sm">
                Nhập thủ công
              </Button>
            </div>
          </div>
        </PaperCard>
      )}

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
            <ReceiptImageViewer
              src={signed.data.signedUrl}
              alt={`Ảnh hóa đơn ${receipt.merchant ?? ""}`.trim()}
              fileName={fileName}
            />
          ) : (
            <EmptyState
              icon="receipt"
              title="Không tải được ảnh"
              description="Thông tin nhận diện vẫn có thể được kiểm tra bên dưới."
            />
          )}
          <div className="receipt-preview-meta">
            <span>
              {receipt.ocrProvider} ·{" "}
              {receipt.confidence === null
                ? "Chưa có độ tin cậy"
                : "Độ tin cậy " + Math.round(receipt.confidence * 100) + "%"}
            </span>
            <strong>
              {receipt.detectedTotal === null
                ? "Chưa có tổng tiền"
                : formatVnd(receipt.detectedTotal)}
            </strong>
          </div>
          <Link className="receipt-back-link" href="/receipts">
            ← Danh sách hóa đơn
          </Link>
        </PaperCard>

        <PaperCard className="receipt-review-card">
          <SectionHeading title="Thông tin nhận diện" />
          {receipt.confidence !== null ? (
            <div className="receipt-confidence">
              <span>Độ tin cậy OCR</span>
              <strong>{Math.round(receipt.confidence * 100)}%</strong>
            </div>
          ) : null}
          <ReceiptReviewForm
            receiptId={receipt.id}
            version={receipt.version}
            merchant={receipt.merchant ?? ""}
            detectedTotal={receipt.detectedTotal}
            purchasedAt={dateInput(receipt.purchasedAt)}
            rows={rows}
          />
          <p className="receipt-delete-gap-note">
            Lưu ý: Xóa toàn bộ hóa đơn gốc hiện chưa có trên máy chủ; bạn có thể
            chỉnh sửa thông tin hoặc xóa từng dòng sản phẩm bên trên.
          </p>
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
