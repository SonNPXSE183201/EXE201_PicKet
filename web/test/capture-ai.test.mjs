import assert from "node:assert/strict";
import test from "node:test";
import { aiErrorMessage, aiResultToDraft, needsAiReading } from "../src/app/(finance)/capture/capture-ai.ts";

const receipt = {
  documentType: "receipt", isPurchaseDocument: true, currency: "VND",
  merchant: "  Cửa hàng  ", date: "2026-12-05", total: 21000,
  items: [{ name: " Táo ", quantity: 2, unitPrice: null, lineTotal: 20000 }],
  subtotal: 20000, tax: 1000, discount: null, fee: null, unreadable: null,
};

test("capture requests AI only when the browser misses a total, date or items", () => {
  const complete = { amount: receipt.total, date: receipt.date, lineItems: receipt.items };
  assert.equal(needsAiReading(complete), false);
  for (const missing of [{ amount: null }, { date: null }, { lineItems: [] }]) {
    assert.equal(needsAiReading({ ...complete, ...missing }), true);
  }
});

test("capture maps printed lines and tax without inventing a payable total", () => {
  const draft = aiResultToDraft(receipt);
  assert.equal(draft.merchant, "Cửa hàng");
  assert.equal(draft.amount, 21000);
  assert.deepEqual(draft.lineItems, [
    { name: "Táo", quantity: 2, unitPrice: 10000, total: 20000, confidence: 0.75 },
  ]);
  assert.equal(draft.needsReview, false);
  assert.equal(aiResultToDraft({ ...receipt, total: null }).amount, null);
});

test("capture keeps conflicting printed amounts and flags foreign currency", () => {
  const draft = aiResultToDraft({ ...receipt, currency: "USD", items: [
    { name: "Táo", quantity: 2, unitPrice: 9000, lineTotal: 20000 },
    { name: "Ghi chú", quantity: null, unitPrice: null, lineTotal: null },
  ] });
  assert.equal(draft.lineItems.length, 1);
  assert.equal(draft.lineItems[0].total, 20000);
  assert.equal(draft.lineItems[0].confidence, 0.5);
  assert.match(draft.currencyWarning, /USD/);
  assert.equal(draft.needsReview, true);
});

test("Free is silent and quota and provider errors have distinct messages", () => {
  assert.equal(aiErrorMessage("OCR_PLAN_REQUIRED"), null);
  assert.match(aiErrorMessage("OCR_QUOTA_EXCEEDED"), /hết lượt/);
  assert.match(aiErrorMessage("OCR_PROVIDER_UNAVAILABLE"), /không trừ lượt/);
});
