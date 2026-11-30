import type { PaymentCustomer, PaymentOrder } from "@picket/domain";

export type Cadence = "monthly" | "yearly";
export type PlanTier = "free" | "plus" | "pro";
export type CatalogPlan = PaymentCustomer["catalog"][number];

export const TIER_NAMES: Record<PlanTier, string> = {
  free: "Miễn phí",
  plus: "Picket Plus",
  pro: "Picket Pro",
};

/** Benefits shown on each plan card (same wording as the mobile plan screen). */
export const TIER_FEATURES: Record<PlanTier, readonly string[]> = {
  free: [
    "Quét hoá đơn trên máy, không trừ lượt",
    "Thu chi, ví, túi ngân sách không giới hạn",
    "Đồng bộ và sao lưu dữ liệu",
  ],
  plus: [
    "Tất cả tính năng miễn phí",
    "30 lượt quét cloud mỗi 24 giờ",
    "Dự báo số dư cuối tháng",
  ],
  pro: [
    "Tất cả tính năng Plus",
    "100 lượt quét cloud mỗi 24 giờ",
    "Kịch bản “Nếu tôi mua…?”",
  ],
};

export function tierOf(value: string | null | undefined): PlanTier {
  return value === "plus" || value === "pro" ? value : "free";
}

/** Plans for the chosen cadence, Plus before Pro. Without yearly SKUs every plan is shown. */
export function plansForCadence(catalog: readonly CatalogPlan[], cadence: Cadence): CatalogPlan[] {
  const hasYearly = catalog.some((plan) => plan.months === 12);
  const months = cadence === "yearly" ? 12 : 1;
  return catalog
    .filter((plan) => !hasYearly || plan.months === months)
    .sort((a, b) => (a.tier === b.tier ? a.months - b.months : a.tier === "plus" ? -1 : 1));
}

export function periodLabel(months: number): string {
  return months === 12 ? "năm" : "tháng";
}

/**
 * `GET/POST /order?id=` answers with that single order only: merge it into the
 * history instead of replacing the list, newest first.
 */
export function mergePaymentCustomer(current: PaymentCustomer, next: PaymentCustomer): PaymentCustomer {
  const byId = new Map<string, PaymentOrder>(current.orders.map((order) => [order.id, order]));
  for (const order of next.orders) byId.set(order.id, order);
  const orders = [...byId.values()].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id),
  );
  return { catalog: next.catalog.length ? next.catalog : current.catalog, orders };
}
