import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), "utf8");

test("shared ReceiptImage renders react-native Image with loading until onLoad, onError retry, and resizeMethod", () => {
  const source = read("./receipt-image.tsx");
  assert.doesNotMatch(source, /expo-image/);
  assert.match(source, /resizeMethod\s*=\s*"resize"/);
  assert.match(source, /onLoad=\{/);
  assert.match(source, /onError=\{/);
  assert.match(source, /ActivityIndicator/);
  assert.match(source, /onRetry/);
});

test("all five receipt image screens use ReceiptImage with resizeMethod='resize' and forceRefresh retry", () => {
  const surfaces = [
    ["../../app/receipts/[id].tsx", true],
    ["../../app/transactions/[id].tsx", true],
    ["./receipt-image-viewer.tsx", false],
    ["../receipts/receipt-gallery-photo.tsx", true],
    ["../../features/capture/duplicate-receipt-sheet.tsx", true],
  ] as const;

  for (const [file, hasCloudLoader] of surfaces) {
    const source = read(file);
    assert.match(source, /<ReceiptImage\b/, `${file} should use ReceiptImage`);
    assert.match(source, /resizeMethod="resize"/, `${file} should set resizeMethod="resize"`);
    assert.match(source, /onRetry=/, `${file} should wire retry handler`);
    if (hasCloudLoader) {
      assert.match(source, /forceRefresh/, `${file} should clear cached signed URL on retry`);
    }
  }
});

test("new transaction seeds the local receipt photo cache and receipt memory before deleting the pending draft", () => {
  const source = read("../../app/transactions/new.tsx");
  const rememberIdx = source.indexOf("rememberReceipt(session.user.id, receipt.receipt)");
  const seedIdx = source.indexOf("await seedReceiptPhotoCache(session.user.id, draft.storagePath!, draft.imageUri)");
  const removeIdx = source.indexOf("await removePendingReceiptDraft(draft);", seedIdx);
  assert.ok(rememberIdx > 0, "rememberReceipt must be called after createReceipt");
  assert.ok(seedIdx > rememberIdx, "seedReceiptPhotoCache must run after createReceipt");
  assert.ok(removeIdx > seedIdx, "seedReceiptPhotoCache must complete before removePendingReceiptDraft");
});

test("receipt-saved and calendar route directly to transaction detail to avoid the receipts/[id] redirect abort loop", () => {
  const saved = read("../../app/receipt-saved.tsx");
  assert.match(saved, /router\.replace\(routes\.transaction\(transactionId\)\)/);
  assert.doesNotMatch(saved, /routes\.receipt\(receiptId\)/);

  const calendar = read("./home-receipt-calendar.tsx");
  assert.match(calendar, /entry\.transactionId \? routes\.transaction\(entry\.transactionId\) : routes\.receipt\(entry\.id\)/);

  const receiptDetail = read("../../app/receipts/[id].tsx");
  assert.match(receiptDetail, /redirectingToTransaction/);
});

test("transactions/[id] starts cloud receipt image loading in parallel with getReceipt", () => {
  const txDetail = read("../../app/transactions/[id].tsx");
  const detailsIdx = txDetail.indexOf("const loadReceiptDetails");
  const imgCallIdx = txDetail.indexOf("if (knownPath) loadImage(knownPath);", detailsIdx);
  const getCallIdx = txDetail.indexOf("picketApi!.getReceipt(", detailsIdx);
  assert.ok(detailsIdx > 0 && imgCallIdx > detailsIdx && getCallIdx > imgCallIdx);
});
