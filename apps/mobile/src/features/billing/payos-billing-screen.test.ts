import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as domain from "@picket/domain";

type Node = { type: unknown; props: Record<string, any> };
function nodes(value: any): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  return value?.props ? [value, ...nodes(value.props.children)] : [];
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
function harness() {
  const slots: any[] = [];
  let cursor = 0, uuid = 0, failCheckout = false, rateLimited = false;
  let customer: any = { catalog: [{ sku: "plus", tier: "plus", months: 1, amount: 19000 }], orders: [] };
  let tier = "free";
  let foreground: (state: string) => void = () => {};
  const calls: any[] = [];
  const state = (initial: any) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], (value: any) => { slots[index] = value; }];
  };
  const effect = (callback: () => any, deps: any[]) => {
    const index = cursor++;
    if (!slots[index] || deps.some((dep, i) => dep !== slots[index].deps[i])) {
      slots[index]?.cleanup?.();
      slots[index] = { deps, cleanup: callback() };
    }
  };
  const api = {
    paymentCustomer: async () => customer,
    currentEntitlements: async () => ({ tier }),
    paymentCheckout: async (_token: string, sku: string, key: string, code?: string) => {
      calls.push(code ? { sku, key, code } : { sku, key });
      if (failCheckout) { failCheckout = false; throw new Error("Connection lost"); }
      if (rateLimited) throw Object.assign(new Error("PAYMENT_RATE_LIMITED"), { status: 429 });
      customer = { ...customer, orders: [{ id: key, order_code: 1, amount: 19000, tier: "plus", status: "pending", expires_at: "2099-01-01", checkout_url: "https://pay.payos.vn/web/qa" }] };
      return customer;
    },
    paymentAction: async (_token: string, id: string, action: string) => {
      calls.push({ id, action });
      if (action === "cancel") customer = { ...customer, orders: customer.orders.map((order: any) => ({ ...order, status: "cancelled" })) };
      return customer;
    },
  };
  const modules: Record<string, any> = {
    react: { useState: state, useRef: (value: any) => { const index = cursor++; return slots[index] ??= { current: value }; }, useEffect: effect },
    "react/jsx-runtime": { jsx: (type: any, props: any) => ({ type, props }), jsxs: (type: any, props: any) => ({ type, props }) },
    "react-native": { View: "View", StyleSheet: { create: (s: any) => s }, AppState: { addEventListener: (_event: string, callback: typeof foreground) => { foreground = callback; return { remove() {} }; } }, Linking: { openURL: async (url: string) => { calls.push({ url }); } } },
    "expo-web-browser": { openAuthSessionAsync: async (url: string) => { calls.push({ url }); return { type: "dismiss" }; }, openBrowserAsync: async (url: string) => { calls.push({ url }); } },
    "expo-linking": { createURL: (path: string) => `com.picket.mobile://${path}` },
    "expo-router": { Redirect: "Redirect" }, "expo-crypto": { randomUUID: () => `request-${++uuid}` },
    "@picket/domain": { ...domain, formatVnd: (amount: number) => String(amount) },
    "@/core/api/client": { picketApi: api },
    "@/features/auth/auth-context": { useAuth: () => ({ session: { user: { id: "qa" }, access_token: "session" } }) },
    "@/features/auth/auth-screen": Object.fromEntries(["AuthField", "AuthMessage", "AuthScreen", "PrimaryButton", "TextLink"].map((name) => [name, name])),
    "@/core/ui/picket-text": { PicketText: "Text" },
    "@/core/ui/picket-ui": { PicketScreen: "PicketScreen", TopAppBar: "TopAppBar" },
    "@/core/ui/figma-ui": { Chip: "Chip", FigmaButton: "FigmaButton", ReceiptDivider: "ReceiptDivider", Skeleton: "Skeleton", figmaShadow: () => ({}) },
    "@/features/billing/billing-title": { planScreenTitle: "Gói dịch vụ" },
    "@/features/billing/billing-ui": Object.fromEntries(["BillingSection", "CadenceToggle", "CurrentPlanHero", "IncludedList", "PlanTiles", "ThankYouCard"].map((name) => [name, name])),
    "@picket/design-tokens": { figmaType: new Proxy({}, { get: () => ({}) }) },
    "@/core/theme/use-mobile-styles": { useMobileStyles: () => ({ colors: {}, styles: {} }) },
    "react-i18next": { useTranslation: () => ({ t: (key: string, values: Record<string, unknown> = {}) => key.replace(/{{(\w+)}}/g, (_m: string, name: string) => String(values[name])) }) },
  };
  const module = { exports: {} as any };
  vm.runInNewContext(ts.transpileModule(readFileSync("src/features/billing/payos-billing-screen.tsx", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    module, exports: module.exports, require: (name: string) => { assert.ok(modules[name], name); return modules[name]; },
    Date, Map, Set, Promise, Boolean, setInterval: () => 0, clearInterval: () => {},
  });
  function render() {
    cursor = 0;
    const outer = module.exports.PayosBillingScreen();
    return outer.type(outer.props);
  }
  return {
    render, calls,
    setTier: (value: string) => { tier = value; },
    failNextCheckout: () => { failCheckout = true; },
    rateLimit: () => { rateLimited = true; },
    setOrders: (orders: any[]) => { customer = { ...customer, orders }; },
    setCatalog: (catalog: any[]) => { customer = { ...customer, catalog }; },
    typeCode(value: string) {
      const field = nodes(render()).find((node) => node.type === "AuthField");
      assert.ok(field, "Missing promo code field");
      field.props.onChangeText(value);
    },
    foreground: () => foreground("active"),
    press(label: string) {
      const button = nodes(render()).find((node) => node.props.label === label);
      assert.ok(button, `Missing control: ${label}`);
      button.props.onPress();
    },
    button(label: string) { return nodes(render()).find((node) => node.props.label === label); },
    text: () => JSON.stringify(render()),
  };
}

test("an unpaid order can be cancelled from the native screen", async () => {
  const app = harness(); app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  app.press("Hủy thanh toán"); await settle();
  assert.deepEqual(app.calls.at(-1), { id: "request-1", action: "cancel" });
  assert.match(app.text(), /Đã hủy/);
});
test("a new checkout after cancellation uses a fresh idempotency key", async () => {
  const app = harness(); app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  app.press("Hủy thanh toán"); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.deepEqual(app.calls.filter((call) => call.sku).map((call) => call.key), ["request-1", "request-2"]);
});
test("an active paid plan is visible and prevents another checkout", async () => {
  const app = harness(); app.setTier("plus"); app.render(); await settle();
  assert.match(app.text(), /PLUS/);
  assert.match(app.text(), /Gói hiện tại/);
  assert.equal(app.button("Nâng cấp lên Plus"), undefined, "A paid plan shows the thank-you card instead of a buy button");
});
test("returning from checkout refreshes the paid order and plan", async () => {
  const app = harness(); app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  app.press("Mở thanh toán"); await settle();
  app.setTier("plus"); app.setOrders([{ id: "request-1", order_code: 1, amount: 19000, status: "paid" }]);
  app.foreground(); await settle();
  assert.match(app.text(), /Đã thanh toán/); assert.match(app.text(), /PLUS/);
  assert.equal(app.button("Hủy thanh toán"), undefined);
  assert.deepEqual(app.calls.find((call) => call.url), { url: "https://pay.payos.vn/web/qa" });
});
test("retry after a lost checkout response reuses its idempotency key", async () => {
  const app = harness(); app.render(); await settle(); app.failNextCheckout();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.match(app.text(), /Không thể cập nhật thanh toán/);
  app.press("Nâng cấp lên Plus"); await settle();
  assert.deepEqual(app.calls.filter((call) => call.sku).map((call) => call.key), ["request-1", "request-1"]);
});
test("rapid checkout taps dispatch a single payment request", async () => {
  const app = harness(); app.render(); await settle();
  app.press("Nâng cấp lên Plus"); app.press("Nâng cấp lên Plus"); await settle();
  assert.equal(app.calls.filter((call) => call.sku).length, 1);
});
test("a pending link shows its 15-minute countdown", async () => {
  const app = harness();
  app.setOrders([{ id: "o1", order_code: 1, amount: 19000, status: "pending", checkout_url: "https://pay.payos.vn/web/qa", expires_at: new Date(Date.now() + 900_000).toISOString() }]);
  app.render(); await settle();
  assert.match(app.text(), /Link hết hạn sau/);
  assert.match(app.text(), /1[45]:[0-5][0-9]/);
});
test("buying again while a link is open asks to cancel the old link first", async () => {
  const app = harness();
  app.setOrders([{ id: "old", order_code: 1, amount: 19000, status: "pending", checkout_url: "https://pay.payos.vn/web/old", expires_at: new Date(Date.now() + 600_000).toISOString() }]);
  app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.equal(app.calls.filter((call) => call.sku).length, 0);
  assert.match(app.text(), /sẽ bị hủy/);
  app.press("Hủy link cũ và tạo link mới"); await settle();
  assert.equal(app.calls.filter((call) => call.sku).length, 1);
});
test("an overdue link is re-checked at PayOS once and never shown as payable", async () => {
  const app = harness();
  app.setOrders([{ id: "late", order_code: 1, amount: 19000, status: "pending", checkout_url: "https://pay.payos.vn/web/late", expires_at: new Date(Date.now() - 1000).toISOString() }]);
  app.render(); await settle();
  app.render(); await settle();
  assert.match(app.text(), /Đang xác minh/);
  assert.equal(app.button("Mở thanh toán"), undefined);
  app.render(); await settle();
  assert.deepEqual(app.calls.filter((call) => call.action === "refresh"), [{ id: "late", action: "refresh" }]);
});
test("a live promotion shows the locked discount and a code is sent with checkout", async () => {
  const app = harness();
  app.setCatalog([{ sku: "plus", tier: "plus", months: 1, amount: 11400, list_amount: 19000, promotion: { id: "p", name: "Sáng lập", description: null, percent: 40, endsAt: null, slotsLeft: 7 } }]);
  app.render(); await settle();
  assert.match(app.text(), /11400/); assert.match(app.text(), /40%/); assert.match(app.text(), /19000/); assert.match(app.text(), /Sáng lập/); assert.match(app.text(), /7/);
  app.typeCode("founder"); app.press("Nâng cấp lên Plus"); await settle();
  assert.deepEqual(app.calls.find((call) => call.sku), { sku: "plus", key: "request-1", code: "FOUNDER" });
});
test("too many payment codes shows the limit instead of a connection error", async () => {
  const app = harness(); app.render(); await settle(); app.rateLimit();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.match(app.text(), /tạo quá nhiều mã thanh toán/);
  assert.doesNotMatch(app.text(), /kiểm tra kết nối/);
});
test("a live link for the same plan and price is reopened instead of creating an order", async () => {
  const app = harness();
  app.setOrders([{ id: "live", sku: "plus", order_code: 1, amount: 19000, status: "pending", checkout_url: "https://pay.payos.vn/web/live", expires_at: new Date(Date.now() + 600_000).toISOString() }]);
  app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.equal(app.calls.filter((call) => call.sku).length, 0);
  assert.deepEqual(app.calls.find((call) => call.url), { url: "https://pay.payos.vn/web/live" });
  assert.doesNotMatch(app.text(), /sẽ bị hủy/);
});
test("a promo code or another price still creates a new order", async () => {
  const app = harness();
  app.setOrders([{ id: "live", sku: "plus", order_code: 1, amount: 25000, status: "pending", checkout_url: "https://pay.payos.vn/web/live", expires_at: new Date(Date.now() + 600_000).toISOString() }]);
  app.render(); await settle();
  app.press("Nâng cấp lên Plus"); await settle();
  assert.match(app.text(), /sẽ bị hủy/, "a different price asks before replacing the link");
  app.press("Giữ link hiện tại"); app.typeCode("founder"); await settle();
  app.setOrders([{ id: "live", sku: "plus", order_code: 1, amount: 19000, status: "pending", checkout_url: "https://pay.payos.vn/web/live", expires_at: new Date(Date.now() + 600_000).toISOString() }]);
  app.press("Nâng cấp lên Plus"); await settle();
  assert.equal(app.calls.filter((call) => call.url).length, 0, "a code is never applied to an old link");
});
