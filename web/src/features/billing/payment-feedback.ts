import type { PaymentOrder } from "@picket/domain";

export const INVALID_PROMO_MESSAGE = "Mã ưu đãi không hợp lệ hoặc đã hết hạn.";

export type InvalidPromoCheckoutResult = { invalidPromo: true };

export function invalidPromoCheckoutResult(
  status: number,
  code: string | undefined,
): InvalidPromoCheckoutResult | null {
  return code?.trim() && (status === 409 || status === 422) ? { invalidPromo: true } : null;
}

export function pendingPaymentCheckMessage(
  order: Pick<PaymentOrder, "status" | "expires_at">,
  now = Date.now(),
): string | null {
  const expiresAt = Date.parse(order.expires_at);
  if (order.status !== "pending" || !Number.isFinite(expiresAt) || expiresAt <= now) return null;

  const expiryTime = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(expiresAt);
  return `Chưa nhận được thanh toán. Mã vẫn còn hiệu lực đến ${expiryTime}.`;
}
