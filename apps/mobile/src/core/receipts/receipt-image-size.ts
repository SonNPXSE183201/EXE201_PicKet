/** Longest side kept for stored receipt photos: sharp enough to read and re-run OCR, small enough to load quickly. */
export const RECEIPT_IMAGE_MAX_SIDE = 1600;
export const RECEIPT_IMAGE_QUALITY = 0.7;

/** Target size that keeps the aspect ratio, or null when the photo is already within the max long edge. */
export function receiptTargetSize(width: number, height: number, maxSide = RECEIPT_IMAGE_MAX_SIDE) {
  if (!(width > 0 && height > 0)) return null;
  const longest = Math.max(width, height);
  if (longest <= maxSide) return null;
  const scale = maxSide / longest;
  return width >= height
    ? { width: maxSide, height: Math.max(1, Math.round(height * scale)) }
    : { width: Math.max(1, Math.round(width * scale)), height: maxSide };
}

/** Every non-empty receipt image URI (jpg, png, webp, content://, extensionless) is compressed to JPEG before upload. */
export function shouldOptimizeReceiptImage(uri: string) {
  return uri.trim().length > 0;
}
