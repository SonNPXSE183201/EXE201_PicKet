import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { mergePaymentCustomer, plansForCadence, tierOf, vietQrTransferContent } from "../src/features/billing/billing-plans.ts";

const order = (id, created_at, status = "pending") => ({
  id, created_at, status, order_code: 1, sku: "picket_plus_monthly", tier: "plus", amount: 39000, currency: "VND",
  payment_link_id: null, checkout_url: null, qr_code: null, expires_at: created_at,
});
const catalog = [
  { sku: "picket_pro_yearly", tier: "pro", months: 12, amount: 990000 },
  { sku: "picket_pro_monthly", tier: "pro", months: 1, amount: 99000 },
  { sku: "picket_plus_monthly", tier: "plus", months: 1, amount: 39000 },
  { sku: "picket_plus_yearly", tier: "plus", months: 12, amount: 390000 },
];

test("a single-order response is merged into the history instead of replacing it", () => {
  const current = { catalog, orders: [order("b", "2026-11-30T02:00:00Z"), order("a", "2026-11-29T02:00:00Z", "paid")] };
  const merged = mergePaymentCustomer(current, { catalog, orders: [order("b", "2026-11-30T02:00:00Z", "cancelled")] });
  assert.deepEqual(merged.orders.map((o) => `${o.id}:${o.status}`), ["b:cancelled", "a:paid"]);
  const created = mergePaymentCustomer(current, { catalog: [], orders: [order("c", "2026-11-30T03:00:00Z")] });
  assert.deepEqual(created.orders.map((o) => o.id), ["c", "b", "a"]);
  assert.equal(created.catalog, catalog, "an empty catalog never wipes the plans on screen");
});

test("plans are filtered by cadence and ordered Plus then Pro", () => {
  assert.deepEqual(plansForCadence(catalog, "monthly").map((p) => p.sku), ["picket_plus_monthly", "picket_pro_monthly"]);
  assert.deepEqual(plansForCadence(catalog, "yearly").map((p) => p.sku), ["picket_plus_yearly", "picket_pro_yearly"]);
  const monthlyOnly = catalog.filter((p) => p.months === 1);
  assert.equal(plansForCadence(monthlyOnly, "yearly").length, 2);
  assert.equal(tierOf("pro"), "pro");
  assert.equal(tierOf("enterprise"), "free");
});

test("checkout shows the VietQR in a modal on the page instead of leaving for PayOS", () => {
  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.match(dialog, /showModal\(\)/);
  assert.match(dialog, /onCancel=\{\(event\) => event\.preventDefault\(\)\}/, "Escape must not close the payment");
  assert.match(dialog, /QRCode\.toDataURL\(value/);
  const panel = readFileSync(new URL("../src/features/billing/payment-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /setQrOrderId\(created\.id\)/);
  assert.match(panel, /mergePaymentCustomer\(current, next\)/);
  assert.doesNotMatch(panel, /window\.confirm/);
});

test("payment calls go through server actions, never browser-to-API (CORS, token exposure)", () => {
  const panel = readFileSync(new URL("../src/features/billing/payment-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /PicketApiClient|NEXT_PUBLIC_API_URL|supabase\/client|access_token/);
  assert.match(panel, /from "\.\/payment-actions"/);
  const actions = readFileSync(new URL("../src/features/billing/payment-actions.ts", import.meta.url), "utf8");
  assert.match(actions, /^"use server";/);
  assert.equal((actions.match(/await requireApiSession\(\)/g) ?? []).length, 3);
});

test("the transfer content is read from the VietQR additional-data field", () => {
  const tlv = (id, value) => `${id}${String(value.length).padStart(2, "0")}${value}`;
  const qr = tlv("00", "01") + tlv("38", tlv("00", "A000000727")) + tlv("54", "39000") + tlv("62", tlv("08", "CSABC123 PK1234567")) + tlv("63", "ABCD");
  assert.equal(vietQrTransferContent(qr), "CSABC123 PK1234567");
  assert.equal(vietQrTransferContent(tlv("00", "01")), null);
  assert.equal(vietQrTransferContent("0099broken"), null);
  assert.equal(vietQrTransferContent(null), null);
  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.match(dialog, /Nội dung thanh toán/);
  assert.match(dialog, /"Kiểm tra thanh toán"/);
  assert.doesNotMatch(dialog, /Tôi đã thanh toán|name="sparkle"/);
  assert.match(dialog, /download=\{`picket-qr-\$\{order\.order_code\}\.png`\}/);
});

test("the QR can be closed and reopened, and a live code of the same plan is reused", () => {
  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.equal((dialog.match(/<ModalDialog labelledBy="payment-qr-title" onClose=\{onClose\}>/g) ?? []).length, 3);
  assert.match(dialog, /className="payment-dialog-close" aria-label="Đóng"/);
  const panel = readFileSync(new URL("../src/features/billing/payment-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /Mở lại mã QR/);
  assert.doesNotMatch(panel, />\s*Tiếp tục thanh toán\s*</);
  assert.match(panel, /setQrOrderId\(reusable\.id\)/);
  assert.match(panel, /instanceof RateLimitedError \? RATE_LIMIT_TEXT/);
  const actions = readFileSync(new URL("../src/features/billing/payment-actions.ts", import.meta.url), "utf8");
  assert.match(actions, /error\.status === 429\) return \{ rateLimited: true \}/);
});

test("checkout reservations are rate limited in the database", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261130170000_payment_reserve_rate_limit.sql", import.meta.url), "utf8");
  assert.match(sql, /interval '1 hour'\)>=5/);
  assert.match(sql, /interval '1 day'\)>=10/);
  assert.match(sql, /raise exception 'PAYMENT_RATE_LIMITED'/);
  // The limit sits after the idempotent-retry branch, so a retry is never refused.
  assert.ok(sql.indexOf("PAYMENT_RATE_LIMITED'") > sql.indexOf("if found then"));
});

test("cancel acts at once and pending rows show a live countdown", () => {
  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(dialog, /confirmCancel|payment-dialog-confirm/);
  assert.match(dialog, /setActing\("cancel"\);\s*onCancel\(\);/);
  const panel = readFileSync(new URL("../src/features/billing/payment-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /Hết hạn sau "\}\s*<b role="timer"/);
});

test("history states use the paper-cut state art and plan buttons are text only", () => {
  const icons = readFileSync(new URL("../src/features/billing/payment-phase-icon.tsx", import.meta.url), "utf8");
  for (const phase of ["pending", "verifying", "review", "paid", "expired", "cancelled"]) {
    const file = `/paper/payment/payment-${phase}-v1.webp`;
    assert.match(icons, new RegExp(`${phase}: "${file}"`), phase);
    assert.ok(statSync(new URL(`../public${file}`, import.meta.url)).size > 1000, file);
  }
  const panel = readFileSync(new URL("../src/features/billing/payment-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /<PaymentPhaseIcon phase=\{phase\} \/>/);
  assert.doesNotMatch(panel, /chevronRight/);
  const css = readFileSync(new URL("../src/features/billing/payment-panel.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\.payment-plan\.is-current\s*\{[^}]*outline/);
  assert.match(css, /html:has\(\.payment-dialog\[open\]\)[^{]*\{ overflow: hidden; \}/);
  const dialog = readFileSync(new URL("../src/features/billing/payment-dialog.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(dialog, /payment-dialog-icon|<Icon name="check" \/>/);
});
