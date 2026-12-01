import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  invalidPromoCheckoutResult,
  pendingPaymentCheckMessage,
} from "../src/features/billing/payment-feedback.ts";

test("invalid promo API responses return a typed result only for an entered code", () => {
  assert.deepEqual(invalidPromoCheckoutResult(409, "SAVE10"), { invalidPromo: true });
  assert.deepEqual(invalidPromoCheckoutResult(422, "SAVE10"), { invalidPromo: true });
  assert.equal(invalidPromoCheckoutResult(409, undefined), null);
  assert.equal(invalidPromoCheckoutResult(422, "  "), null);
  assert.equal(invalidPromoCheckoutResult(500, "SAVE10"), null);

  const actions = readFileSync(new URL("../src/features/billing/payment-actions.ts", import.meta.url), "utf8");
  assert.match(actions, /\{ invalidPromo: true \}/);
  assert.match(actions, /invalidPromoCheckoutResult\(error\.status, code\)/);
});

test("a manual payment check reports a pending order's Vietnam expiry time", () => {
  const now = Date.parse("2026-12-01T06:00:00.000Z");
  const order = { status: "pending", expires_at: "2026-12-01T06:45:00.000Z" };
  assert.equal(
    pendingPaymentCheckMessage(order, now),
    "Chưa nhận được thanh toán. Mã vẫn còn hiệu lực đến 13:45.",
  );
  assert.equal(pendingPaymentCheckMessage({ ...order, status: "paid" }, now), null);
  assert.equal(pendingPaymentCheckMessage({ ...order, expires_at: "2026-12-01T05:59:00.000Z" }, now), null);

  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.match(dialog, /pendingPaymentCheckMessage\(checkedOrder\)/);
  assert.match(dialog, /className="payment-check-status" role="status" aria-live="polite"/);
});
