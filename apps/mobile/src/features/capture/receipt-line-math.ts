import type { ReceiptDraftLine } from "@/core/ocr/receipt-parser";

/** Parses an edited number: Vietnamese "1.500" thousands for money, "0,5" or "0.5" for quantity. */
export function parseLineNumber(text: string, decimal: boolean): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (decimal) {
    if (!/^\d+(?:[.,]\d{1,3})?$/.test(trimmed)) return null;
    const value = Number(trimmed.replace(",", "."));
    return value > 0 ? value : null;
  }
  if (!/^\d{1,3}(?:[.,\s]?\d{3})*$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/[.,\s]/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}

/** Match the API's one-unit tolerance for a printed line total. */
export function lineMismatch(line: Pick<ReceiptDraftLine, "quantity" | "unitPrice" | "total">) {
  return Math.abs(line.quantity * line.unitPrice - line.total) > 1;
}
