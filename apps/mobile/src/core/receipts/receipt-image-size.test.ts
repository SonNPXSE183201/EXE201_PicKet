import assert from "node:assert/strict";
import test from "node:test";
import {
  RECEIPT_IMAGE_MAX_SIDE,
  RECEIPT_IMAGE_QUALITY,
  receiptTargetSize,
  shouldOptimizeReceiptImage,
} from "./receipt-image-size";

test("receipt upload compression targets 1600px max long edge at 0.7 JPEG quality", () => {
  assert.equal(RECEIPT_IMAGE_MAX_SIDE, 1600);
  assert.equal(RECEIPT_IMAGE_QUALITY, 0.7);
});

test("a 12-megapixel camera photo is reduced to a 1600px long side with its aspect ratio", () => {
  assert.deepEqual(receiptTargetSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(receiptTargetSize(4000, 3000), { width: 1600, height: 1200 });
});

test("photos already within 1600px do not resize dimensions but still return null target size", () => {
  assert.equal(receiptTargetSize(1080, 1600), null);
  assert.equal(receiptTargetSize(900, 1200), null);
  assert.equal(receiptTargetSize(0, 0), null);
});

test("every image format (jpg, png, webp, content URI, no extension) is eligible for JPEG compression", () => {
  assert.equal(shouldOptimizeReceiptImage("file:///x/photo.jpg"), true);
  assert.equal(shouldOptimizeReceiptImage("file:///x/photo.JPEG"), true);
  assert.equal(shouldOptimizeReceiptImage("file:///x/scan.png"), true);
  assert.equal(shouldOptimizeReceiptImage("file:///x/scan.webp"), true);
  assert.equal(shouldOptimizeReceiptImage("content://media/external/images/media/42"), true);
  assert.equal(shouldOptimizeReceiptImage("file:///x/photo-no-ext"), true);
  assert.equal(shouldOptimizeReceiptImage(""), false);
  assert.equal(shouldOptimizeReceiptImage("   "), false);
});
