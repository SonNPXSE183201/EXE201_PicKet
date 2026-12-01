export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidReceiptId(value: string | undefined | null): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function captureSavedHref(receiptId: string, duplicate = false): string {
  const params = new URLSearchParams({ receipt: receiptId });
  if (duplicate) params.set("duplicate", "exact_hash");
  return `/capture/saved?${params.toString()}`;
}

export function receiptDetailHref(receiptId: string, duplicate = false): string {
  const suffix = duplicate ? "?duplicate=exact_hash" : "?saved=1";
  return `/receipts/${encodeURIComponent(receiptId)}${suffix}`;
}

export function formatReceiptPurchasedDate(iso: string | null | undefined): string {
  if (!iso) return "Chưa rõ ngày mua";
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return iso.slice(0, 10);
  return `${day}/${month}/${year}`;
}
