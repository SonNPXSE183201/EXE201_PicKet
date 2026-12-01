import type { KitTone, NoticeTone } from "@/core/ui/kit";

export type ReceiptOcrStatus =
  | "processing"
  | "review_required"
  | "failed"
  | "confirmed";

export interface ReceiptStatusMeta {
  status: ReceiptOcrStatus;
  label: string;
  headline: string;
  description: string;
  badge: NoticeTone;
  icon: string;
  tone: KitTone;
  stepLabel?: string;
  progressPercent?: number;
}

const STATUS_MAP: Record<ReceiptOcrStatus, ReceiptStatusMeta> = {
  processing: {
    status: "processing",
    label: "Đang xử lý",
    headline: "Đang nhận diện",
    description: "Đang đọc cửa hàng, ngày mua và tổng tiền từ ảnh hóa đơn…",
    badge: "neutral",
    icon: "sparkle",
    tone: "blue",
    stepLabel: "Bước 2/3 · Trích xuất nội dung",
    progressPercent: 66,
  },
  review_required: {
    status: "review_required",
    label: "Cần xem lại",
    headline: "Cần xem lại thông tin",
    description:
      "Một vài chi tiết chưa chắc chắn. Hãy đối chiếu ảnh gốc, tổng tiền và dòng hàng trước khi xác nhận.",
    badge: "warning",
    icon: "alert",
    tone: "peach",
  },
  failed: {
    status: "failed",
    label: "Lỗi ảnh",
    headline: "Ảnh khó đọc",
    description:
      "Ảnh hơi mờ hoặc không trích xuất được nội dung. Bạn có thể chụp lại hoặc nhập thủ công bên dưới.",
    badge: "danger",
    icon: "alert",
    tone: "peach",
  },
  confirmed: {
    status: "confirmed",
    label: "Đã xác nhận",
    headline: "Đã lưu hóa đơn",
    description: "Thông tin hóa đơn đã được xác nhận và lưu vào kho của bạn.",
    badge: "success",
    icon: "check",
    tone: "mint",
  },
};

export function receiptStatusMeta(status: string): ReceiptStatusMeta {
  if (status === "confirmed") return STATUS_MAP.confirmed;
  if (status === "review_required") return STATUS_MAP.review_required;
  if (status === "processing") return STATUS_MAP.processing;
  return STATUS_MAP.failed;
}

export function summarizeReceiptStatuses(
  receipts: ReadonlyArray<{ status: string; detectedTotal: number | null }>,
) {
  let processing = 0;
  let reviewRequired = 0;
  let failed = 0;
  let confirmed = 0;
  let totalValue = 0;

  for (const receipt of receipts) {
    if (receipt.status === "processing") processing += 1;
    else if (receipt.status === "review_required") reviewRequired += 1;
    else if (receipt.status === "confirmed") confirmed += 1;
    else failed += 1;
    totalValue += receipt.detectedTotal ?? 0;
  }

  return {
    total: receipts.length,
    processing,
    reviewRequired,
    failed,
    confirmed,
    totalValue,
  };
}

export const MIN_VIEWER_ZOOM = 1;
export const MAX_VIEWER_ZOOM = 3;
export const VIEWER_ZOOM_STEP = 0.5;

export function clampViewerZoom(value: number): number {
  if (!Number.isFinite(value)) return MIN_VIEWER_ZOOM;
  const rounded = Math.round(value * 100) / 100;
  return Math.min(MAX_VIEWER_ZOOM, Math.max(MIN_VIEWER_ZOOM, rounded));
}

export function nextRotationAngle(current: number): number {
  const normalized = ((current % 360) + 360) % 360;
  return (normalized + 90) % 360;
}

export function receiptFileName(storagePath: string): string {
  const cleaned = storagePath.trim().split("/").filter(Boolean);
  return cleaned.at(-1) ?? "hoa-don.jpg";
}
