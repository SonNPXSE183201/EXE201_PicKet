import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError } from "@picket/api-client";
import { formatVnd } from "@picket/domain";

import { requireApiSession } from "@/core/auth/require-api-session";
import { createClient } from "@/core/supabase/server";
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  PageHeader,
  PaperCard,
  SectionHeading,
} from "@/core/ui/kit";

import {
  formatReceiptPurchasedDate,
  isValidReceiptId,
  receiptDetailHref,
} from "../capture-helpers";
import "../capture.css";

interface PageProps {
  searchParams: Promise<{ receipt?: string; duplicate?: string }>;
}

export default async function CaptureSavedPage({ searchParams }: PageProps) {
  const [{ accessToken, api }, query] = await Promise.all([
    requireApiSession(),
    searchParams,
  ]);
  const receiptId = query.receipt?.trim();
  const isDuplicate = query.duplicate === "exact_hash";

  if (!isValidReceiptId(receiptId)) {
    return (
      <div className="capture-page">
        <PageHeader
          eyebrow="Hóa đơn & chứng từ"
          title="Xác nhận lưu hóa đơn"
          subtitle="Không tìm thấy mã hóa đơn vừa lưu trong đường dẫn."
          actions={
            <Button href="/receipts" variant="secondary">
              Về hóa đơn
            </Button>
          }
        />
        <PaperCard serrated>
          <EmptyState
            icon="receipt"
            title="Chưa có hóa đơn để hiển thị"
            description="Hãy chụp hoặc tải lên hóa đơn mới, hoặc mở kho lưu trữ để xem các hóa đơn đã lưu."
            action={
              <div className="capture-saved-empty-actions">
                <Button href="/capture" icon="camera">
                  Lưu thêm hoá đơn
                </Button>
                <Button href="/receipts" variant="secondary">
                  Về kho hoá đơn
                </Button>
              </div>
            }
          />
        </PaperCard>
      </div>
    );
  }

  const { receipt } = await api.getReceipt(accessToken, receiptId).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });

  const supabase = await createClient();
  const signed = await supabase.storage
    .from("picket-media")
    .createSignedUrl(receipt.storagePath, 300);

  const detailHref = receiptDetailHref(receipt.id, isDuplicate);

  return (
    <div className="capture-page">
      <PageHeader
        eyebrow="Hóa đơn & chứng từ"
        title={isDuplicate ? "Hóa đơn đã có trong túi" : "Đã cất vào túi!"}
        subtitle="Ảnh hóa đơn và thông tin nhận diện đã được lưu vào tài khoản của bạn."
        actions={
          <Button href="/receipts" variant="secondary">
            Về kho hoá đơn
          </Button>
        }
      />

      {isDuplicate ? (
        <Notice tone="warning" title="Ảnh hóa đơn đã tồn tại">
          Ảnh này trùng khớp hoàn toàn với một hóa đơn đã lưu trước đó. Hệ thống hiển thị lại bản ghi gốc để tránh lưu trùng.
        </Notice>
      ) : (
        <Notice tone="success" title="Lưu thành công">
          Hóa đơn đã được lưu an toàn trong kho riêng của bạn. Bạn có thể đối chiếu chi tiết hoặc ghi nhận giao dịch ngay.
        </Notice>
      )}

      <section className="capture-saved-grid" aria-label="Thông tin hóa đơn vừa lưu">
        <PaperCard className="capture-saved-preview-card" serrated>
          <SectionHeading title="Ảnh hóa đơn đã lưu" />
          {signed.data?.signedUrl ? (
            <div className="capture-saved-img-wrap">
              {/* Short-lived signed URL generated from the authenticated user's Storage policy. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signed.data.signedUrl}
                alt={`Ảnh hóa đơn ${receipt.merchant ?? ""}`.trim()}
                className="capture-saved-img"
              />
            </div>
          ) : (
            <div className="capture-saved-img-fallback">
              <Image
                src="/paper/receipt-envelope-v1.png"
                alt=""
                width={96}
                height={96}
              />
              <p>Ảnh đã được lưu, hiện chưa tải được bản xem trước.</p>
            </div>
          )}
        </PaperCard>

        <PaperCard className="capture-saved-summary-card" serrated>
          <div className="capture-saved-hero">
            <Image
              src="/paper/receipt-envelope-v1.png"
              alt=""
              width={72}
              height={72}
              className="capture-saved-art"
            />
            <div className="capture-saved-hero-copy">
              <Badge
                status={
                  receipt.status === "confirmed"
                    ? "success"
                    : receipt.status === "review_required"
                      ? "warning"
                      : "neutral"
                }
              >
                {receipt.status === "confirmed"
                  ? "Đã xác nhận"
                  : receipt.status === "review_required"
                    ? "Cần kiểm tra"
                    : "Đã lưu"}
              </Badge>
              <h2>{receipt.merchant?.trim() || "Chưa có tên cửa hàng"}</h2>
              <strong className="capture-saved-total">
                {receipt.detectedTotal !== null
                  ? formatVnd(receipt.detectedTotal)
                  : "Chưa có tổng tiền"}
              </strong>
            </div>
          </div>

          <dl className="capture-saved-meta">
            <div>
              <dt>Cửa hàng</dt>
              <dd>{receipt.merchant?.trim() || "Chưa có tên cửa hàng"}</dd>
            </div>
            <div>
              <dt>Ngày mua</dt>
              <dd>{formatReceiptPurchasedDate(receipt.purchasedAt)}</dd>
            </div>
            <div>
              <dt>Tổng hóa đơn</dt>
              <dd>
                {receipt.detectedTotal !== null
                  ? formatVnd(receipt.detectedTotal)
                  : "Chưa có tổng tiền"}
              </dd>
            </div>
            <div>
              <dt>Nhận diện</dt>
              <dd>
                {receipt.ocrProvider === "pp-ocr" ? "Cloud OCR" : "Nhập thủ công"}
                {receipt.lineItems.length > 0
                  ? ` · ${receipt.lineItems.length} dòng hàng`
                  : ""}
              </dd>
            </div>
          </dl>

          <p className="capture-saved-note">
            Hóa đơn chưa tự động tạo giao dịch. Chọn bước tiếp theo phù hợp bên dưới.
          </p>

          <div className="capture-saved-actions">
            <Button href={detailHref} icon="receipt">
              Xem hoá đơn
            </Button>
            <Button href="/capture" variant="secondary" icon="camera">
              Lưu thêm hoá đơn
            </Button>
            <Button href="/transactions#new" variant="secondary" icon="plus">
              Tạo giao dịch
            </Button>
          </div>

          <div className="capture-saved-back">
            <Link href="/dashboard">Về màn hình tổng quan →</Link>
          </div>
        </PaperCard>
      </section>
    </div>
  );
}
