import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aiImageSize, aiLineToDraftLine, aiResultToDraft, itemsMatchTotal, needsAiReading, type ReceiptAiResult } from "./receipt-ai";

const base: ReceiptAiResult = {
  documentType: "receipt", isPurchaseDocument: true, merchant: "7-ELEVEN", date: "2026-08-10", currency: "VND",
  items: [], subtotal: null, discount: null, tax: null, fee: null, total: 54000, unreadable: null,
};

describe("needsAiReading", () => {
  const good = { merchant: "Shop", amount: 54000, date: "2026-08-10", lineItems: [{ name: "a", quantity: 1, unitPrice: 1, total: 1, confidence: 1 }], needsReview: false };
  it("keeps a complete on-device reading", () => assert.equal(needsAiReading(good), false));
  it("asks Gemini when a field is missing or flagged", () => {
    assert.equal(needsAiReading({ ...good, amount: null }), true);
    assert.equal(needsAiReading({ ...good, date: null }), true);
    assert.equal(needsAiReading({ ...good, lineItems: [] }), true);
    assert.equal(needsAiReading({ ...good, needsReview: true }), true);
    assert.equal(needsAiReading(good, true), true);
  });
});

describe("aiLineToDraftLine", () => {
  it("keeps printed values and flags qty x unit disagreement without fixing it", () => {
    assert.deepEqual(aiLineToDraftLine({ name: "Sữa", quantity: 2, unitPrice: 8000, lineTotal: 16000 }), { name: "Sữa", quantity: 2, unitPrice: 8000, total: 16000, confidence: 0.95 });
    const odd = aiLineToDraftLine({ name: "Trà", quantity: 1, unitPrice: 70000, lineTotal: 60000 })!;
    assert.equal(odd.total, 60000); assert.equal(odd.unitPrice, 70000); assert.ok(odd.confidence < 0.7);
  });
  it("derives a missing unit price from printed qty and total", () => {
    assert.deepEqual(aiLineToDraftLine({ name: "Kẹo", quantity: 2, unitPrice: null, lineTotal: 16000 }), { name: "Kẹo", quantity: 2, unitPrice: 8000, total: 16000, confidence: 0.75 });
  });
  it("lowers confidence when the quantity is inferred", () => {
    const line = aiLineToDraftLine({ name: "Phí", quantity: null, unitPrice: null, lineTotal: 15000 })!;
    assert.equal(line.quantity, 1); assert.ok(line.confidence < 0.7);
    assert.equal(aiLineToDraftLine({ name: "Thịt", quantity: null, unitPrice: 127000, lineTotal: 28448 })!.quantity, 0.224);
  });
  it("drops option rows without a price and nameless rows", () => {
    assert.equal(aiLineToDraftLine({ name: "- Ít đường", quantity: 1, unitPrice: 0, lineTotal: 0 }), null);
    assert.equal(aiLineToDraftLine({ name: "- Nắp", quantity: 1, unitPrice: null, lineTotal: null }), null);
    assert.equal(aiLineToDraftLine({ name: "  ", quantity: 1, unitPrice: 1000, lineTotal: 1000 }), null);
  });
});

describe("aiResultToDraft", () => {
  it("reads a clean receipt without review", () => {
    const draft = aiResultToDraft({ ...base, items: [
      { name: "Kẹo", quantity: 2, unitPrice: null, lineTotal: 16000 },
      { name: "Coca", quantity: 1, unitPrice: null, lineTotal: 28000 },
      { name: "Đá", quantity: 1, unitPrice: null, lineTotal: 10000 },
    ] });
    assert.equal(draft.amount, 54000); assert.equal(draft.lineItems.length, 3);
    assert.equal(draft.needsReview, false); assert.equal(draft.reviewReason, null);
  });
  it("never fills a missing total from the items", () => {
    const draft = aiResultToDraft({ ...base, total: null, items: [{ name: "A", quantity: 1, unitPrice: 5000, lineTotal: 5000 }] });
    assert.equal(draft.amount, null); assert.equal(draft.needsReview, true);
  });
  it("flags items that do not add up to the total (misread line)", () => {
    const draft = aiResultToDraft({ ...base, total: 66000, items: [
      { name: "Bia", quantity: 2, unitPrice: null, lineTotal: 66000 },
      { name: "Đá", quantity: 1, unitPrice: null, lineTotal: 10000 },
    ] });
    assert.match(draft.reviewReason ?? "", /chưa khớp/);
  });
  it("accepts discount, VAT and shipping arithmetic", () => {
    const lines = [{ name: "A", quantity: 1, unitPrice: 100000, total: 100000, confidence: 1 }];
    assert.ok(itemsMatchTotal({ subtotal: null, discount: 10000, tax: 8000, fee: 15000, total: 113000 }, lines));
    assert.ok(itemsMatchTotal({ subtotal: null, discount: null, tax: null, fee: null, total: 100000 }, lines));
  });
  it("warns about a foreign currency", () => {
    const draft = aiResultToDraft({ ...base, currency: "IDR", total: 320458 });
    assert.match(draft.currencyWarning ?? "", /IDR/); assert.equal(draft.needsReview, true);
  });
  it("marks non-purchase images for review", () => {
    assert.match(aiResultToDraft({ ...base, isPurchaseDocument: false }).reviewReason ?? "", /không giống/);
  });
});

describe("aiImageSize", () => {
  it("keeps small images and long receipts readable", () => {
    assert.equal(aiImageSize(1200, 1600), null);
    const tall = aiImageSize(1000, 6000)!;
    assert.equal(tall.height, 3072); assert.ok(tall.width >= 500);
    const photo = aiImageSize(3000, 4000)!;
    assert.ok(photo.width * photo.height <= 4_200_000);
  });
});
