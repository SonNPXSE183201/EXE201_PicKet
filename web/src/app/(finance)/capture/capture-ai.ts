import type { ReceiptAiResponse } from "@picket/api-client";
import type { ReceiptDraft, ReceiptDraftLine } from "@/core/finance/receipt-parser";

type ReceiptAiResult = ReceiptAiResponse["result"];

export function needsAiReading(draft: Pick<ReceiptDraft, "amount" | "date" | "lineItems">) {
  return draft.amount === null || !draft.date || draft.lineItems.length === 0;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.01);
const money = (value: number) => Math.round(value);

/**
 * Builds one editable row from what the document printed. A value the document did not print
 * may be derived from the other two for display, but the row's confidence drops so the review
 * screen asks the user to check it. qty x unit that disagrees with the printed line total is
 * flagged, never corrected. Rows with no price at all (options such as "- Ít đường") are dropped.
 */
export function aiLineToDraftLine(item: ReceiptAiResult["items"][number]): ReceiptDraftLine | null {
  const name = item.name.trim();
  const { quantity: q, unitPrice: u, lineTotal: t } = item;
  if (!name) return null;
  const has = (value: number | null): value is number => typeof value === "number" && Number.isFinite(value);
  if (has(q) && has(u) && has(t)) {
    if (t === 0 && u === 0) return null;
    return { name, quantity: q, unitPrice: u, total: t, confidence: close(q * u, t) ? 0.95 : 0.5 };
  }
  if (has(q) && has(t)) {
    if (t === 0) return null;
    // The unit price follows from two printed values (7-Eleven prints no unit price).
    return { name, quantity: q, unitPrice: q > 0 ? money(t / q) : t, total: t, confidence: 0.75 };
  }
  if (has(u) && has(t)) {
    if (t === 0 && u === 0) return null;
    const derived = u > 0 ? t / u : 1;
    const whole = Math.abs(derived - Math.round(derived)) < 0.001;
    return { name, quantity: whole ? Math.round(derived) : Number(derived.toFixed(3)), unitPrice: u, total: t, confidence: 0.6 };
  }
  if (has(t)) return t === 0 ? null : { name, quantity: 1, unitPrice: t, total: t, confidence: 0.55 };
  if (has(q) && has(u)) return u === 0 ? null : { name, quantity: q, unitPrice: u, total: money(q * u), confidence: 0.6 };
  return null;
}

/** Sum of item totals agrees with the payable total under the usual receipt arithmetic. */
export function itemsMatchTotal(result: Pick<ReceiptAiResult, "subtotal" | "discount" | "tax" | "fee" | "total">, lines: ReceiptDraftLine[]) {
  if (result.total === null || lines.length === 0) return true;
  const sum = lines.reduce((acc, line) => acc + line.total, 0);
  const discount = result.discount ?? 0;
  const extra = (result.tax ?? 0) + (result.fee ?? 0);
  return [sum, sum - discount, sum + extra, sum - discount + extra]
    .some((candidate) => typeof candidate === "number" && close(candidate, result.total!));
}

export function aiResultToDraft(result: ReceiptAiResult) {
  const lineItems = result.items.map(aiLineToDraftLine).filter((line): line is ReceiptDraftLine => line !== null);
  const currency = /^[A-Z]{3}$/.test(result.currency) ? result.currency : "VND";
  const currencyWarning = currency === "VND" ? null
    : `Hóa đơn dùng ${currency}. Picket chỉ lưu VND, hãy quy đổi số tiền trước khi lưu.`;
  // The payable total is only ever the printed one: a missing total stays empty.
  const amount = result.total !== null && result.total > 0 ? result.total : null;
  const reviewReason = !result.isPurchaseDocument ? "Ảnh không giống hóa đơn mua hàng. Hãy kiểm tra lại."
    : amount === null ? "Chưa đọc được tổng tiền."
    : !result.date ? "Chưa đọc được ngày hóa đơn."
    : !itemsMatchTotal(result, lineItems) ? "Tổng các món chưa khớp tổng tiền. Hãy đối chiếu ảnh."
    : lineItems.some((line) => line.confidence < 0.7) ? "Có món chưa chắc chắn số lượng hoặc đơn giá."
    : result.unreadable ? "Một phần hóa đơn bị mờ hoặc bị cắt."
    : null;
  return {
    merchant: result.merchant?.trim() || null,
    amount,
    date: result.date,
    currency,
    lineItems,
    needsReview: reviewReason !== null || currencyWarning !== null,
    reviewReason,
    currencyWarning,
  };
}

/** User-facing text for API error codes of the Gemini reading. */
export function aiErrorMessage(code: string | null) {
  switch (code) {
    case "OCR_QUOTA_EXCEEDED": return "Bạn đã dùng hết lượt đọc nâng cao tháng này. Hãy kiểm tra và sửa thông tin bên dưới.";
    case "OCR_PLAN_REQUIRED": return null;
    case "OCR_PROVIDER_UNAVAILABLE": return "Chưa đọc nâng cao được lúc này (không trừ lượt). Hãy kiểm tra thông tin bên dưới.";
    default: return "Không kết nối được để đọc nâng cao. Hãy kiểm tra thông tin bên dưới.";
  }
}
