"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatPaymentCountdown,
  formatVnd,
  openPaymentOrder,
  PAYMENT_ORDER_PHASE_LABELS,
  paymentOrderPhase,
  paymentSecondsLeft,
  type PaymentCustomer,
} from "@picket/domain";
import { Icon } from "@/core/ui/workspace-icon";
import {
  TIER_FEATURES,
  TIER_NAMES,
  mergePaymentCustomer,
  periodLabel,
  plansForCadence,
  type Cadence,
  type CatalogPlan,
  type PlanTier,
} from "./billing-plans";
import { PaymentPhaseIcon } from "./payment-phase-icon";
import { ConfirmPaymentDialog, QrPaymentDialog } from "./payment-dialog";
import { checkoutPayment, paymentOrderAction, readPaymentOrder } from "./payment-actions";
import { INVALID_PROMO_MESSAGE } from "./payment-feedback";
import "./payment-panel.css";

const POLL_MS = 4000;
const ERROR_TEXT = "Không thể cập nhật thanh toán. Vui lòng thử lại; không tạo đơn mới nếu đang có đơn chờ.";
const RATE_LIMIT_TEXT = "Bạn đã tạo quá nhiều mã thanh toán. Vui lòng thử lại sau ít phút hoặc dùng lại mã đang chờ.";

class RateLimitedError extends Error {}
class InvalidPromoError extends Error {}

const PHASE_TONE = {
  pending: "warning",
  verifying: "warning",
  review: "warning",
  paid: "success",
  expired: "muted",
  cancelled: "muted",
} as const;

export function PaymentPanel({
  initial,
  tier,
  autoVerifyId,
  showPlans = true,
}: {
  initial: PaymentCustomer;
  tier: PlanTier;
  /** Order the customer just came back from: it is re-read at PayOS on load. */
  autoVerifyId?: string;
  showPlans?: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [promoError, setPromoError] = useState("");
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [confirmPlan, setConfirmPlan] = useState<CatalogPlan | null>(null);
  const [qrOrderId, setQrOrderId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  const verified = useRef(new Set<string>());
  const paid = tier !== "free";
  const hasPending = data.orders.some((o) => o.status === "pending");

  useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasPending]);

  const run = useCallback(
    async (action: () => Promise<PaymentCustomer>): Promise<PaymentCustomer | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setBusy(true);
      setError("");
      try {
        const next = await action();
        setData((current) => mergePaymentCustomer(current, next));
        // Plan and quota are rendered by the server page: re-read them after every payment change.
        router.refresh();
        return next;
      } catch (cause) {
        if (cause instanceof InvalidPromoError) {
          setPromoError(INVALID_PROMO_MESSAGE);
        } else {
          setError(cause instanceof RateLimitedError ? RATE_LIMIT_TEXT : ERROR_TEXT);
        }
        return null;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (!autoVerifyId || verified.current.has(autoVerifyId)) return;
    verified.current.add(autoVerifyId);
    void run(() => paymentOrderAction(autoVerifyId, "refresh"));
  }, [autoVerifyId, run]);

  // A link that runs out is re-read at PayOS by the server before it is
  // treated as expired, so last-second payments are not lost.
  useEffect(() => {
    const overdue = data.orders.find(
      (o) => o.status === "pending" && paymentOrderPhase(o, now) === "verifying" && !verified.current.has(o.id),
    );
    if (!overdue || inFlight.current) return;
    verified.current.add(overdue.id);
    void run(() => paymentOrderAction(overdue.id, "refresh"));
  }, [data, now, run]);

  const qrOrder = qrOrderId ? data.orders.find((o) => o.id === qrOrderId) ?? null : null;
  const qrStatus = qrOrder?.status;

  // While the QR is on screen, read the order (no PayOS call) so the PayOS
  // webhook's update shows up without the customer pressing anything.
  useEffect(() => {
    if (!qrOrderId || qrStatus !== "pending") return;
    let stopped = false;
    const timer = setInterval(() => {
      if (inFlight.current || document.hidden) return;
      readPaymentOrder(qrOrderId)
        .then((next) => {
          if (stopped) return;
          setData((current) => mergePaymentCustomer(current, next));
          if (next.orders.some((o) => o.id === qrOrderId && o.status === "paid")) router.refresh();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [qrOrderId, qrStatus, router]);

  const open = openPaymentOrder(data.orders, now);
  const plans = plansForCadence(data.catalog, cadence);
  const hasYearly = data.catalog.some((plan) => plan.months === 12);

  async function checkout(plan: CatalogPlan, promo: string | undefined) {
    setPromoError("");
    // The same plan at the same price still has a live code: show it again
    // instead of opening another PayOS link.
    const reusable = promo
      ? undefined
      : data.orders.find(
          (o) =>
            o.status === "pending" &&
            o.sku === plan.sku &&
            o.amount === plan.amount &&
            o.qr_code &&
            paymentOrderPhase(o, Date.now()) === "pending",
        );
    if (reusable) {
      setConfirmPlan(null);
      setQrOrderId(reusable.id);
      return;
    }
    const scope = `${plan.sku}|${promo ?? ""}`;
    const next = await run(() => {
      const key = keys.current.get(scope) ?? crypto.randomUUID();
      keys.current.set(scope, key);
      return checkoutPayment(plan.sku, key, promo).then((result) => {
        if ("rateLimited" in result) throw new RateLimitedError();
        if ("invalidPromo" in result) throw new InvalidPromoError();
        // Each successful purchase gets a fresh key (new orderCode).
        keys.current.delete(scope);
        return result;
      });
    });
    if (!next) return;
    const created = openPaymentOrder(next.orders, Date.now());
    setConfirmPlan(null);
    if (created) setQrOrderId(created.id);
  }

  return (
    <>
      {showPlans && (
        <section className="payment-plans" aria-labelledby="payment-plans-title">
          <div className="payment-plans-head">
            <div>
              <p className="payment-eyebrow">Gói dịch vụ</p>
              <h2 id="payment-plans-title">Chọn nhịp phù hợp với bạn</h2>
              <p>Bạn có thể tiếp tục dùng các tính năng cơ bản miễn phí. Thanh toán trước, không tự động gia hạn.</p>
            </div>
            {hasYearly && (
              <div className="payment-cadence" role="radiogroup" aria-label="Kỳ thanh toán">
                {(["monthly", "yearly"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={cadence === value}
                    className={cadence === value ? "is-active" : undefined}
                    onClick={() => setCadence(value)}
                  >
                    {value === "monthly" ? "Thanh toán hàng tháng" : "Thanh toán hàng năm"}
                  </button>
                ))}
              </div>
            )}
          </div>
          {error && !confirmPlan && !qrOrder ? <p className="mutation-error" role="alert">{error}</p> : null}
          {!data.catalog.length && <p className="payment-empty">Các gói thanh toán trên web chưa mở bán.</p>}
          <div className="payment-plan-grid">
            <article className={`payment-plan tier-free${tier === "free" ? " is-current" : ""}`}>
              <span className="payment-plan-icon"><Icon name="wallet" /></span>
              <h3>{TIER_NAMES.free}</h3>
              <p className="payment-plan-price">0 ₫</p>
              <span className="payment-chip">{tier === "free" ? "Đang dùng" : "Gói cơ bản"}</span>
              <FeatureList items={TIER_FEATURES.free} />
              <button type="button" className="button secondary" disabled>
                {tier === "free" ? "Gói đang dùng" : "Luôn có sẵn"}
              </button>
            </article>
            {plans.map((plan) => {
              const current = tier === plan.tier;
              return (
                <article key={plan.sku} className={`payment-plan tier-${plan.tier}${current ? " is-current" : ""}`}>
                  <span className="payment-plan-icon"><Icon name="sparkle" /></span>
                  <h3>{TIER_NAMES[plan.tier]}</h3>
                  <p className="payment-plan-price">
                    {formatVnd(plan.amount)} <small>/ {periodLabel(plan.months)}</small>
                  </p>
                  {plan.promotion && plan.list_amount ? (
                    <p className="payment-plan-promo">
                      <s>{formatVnd(plan.list_amount)}</s> · giảm {plan.promotion.percent}% · {plan.promotion.name}
                      {plan.promotion.slotsLeft !== null ? ` · còn ${plan.promotion.slotsLeft} suất` : ""}
                    </p>
                  ) : null}
                  <span className="payment-chip">
                    {current ? "Đang dùng" : plan.promotion ? `Ưu đãi -${plan.promotion.percent}%` : plan.tier === "pro" ? "Nhiều lượt quét nhất" : "Phổ biến"}
                  </span>
                  <FeatureList items={TIER_FEATURES[plan.tier]} />
                  <button
                    type="button"
                    className={current ? "button secondary" : "button primary"}
                    disabled={busy || paid}
                    onClick={() => {
                      setError("");
                      setPromoError("");
                      setConfirmPlan(plan);
                    }}
                  >
                    {current ? "Gói đang dùng" : "Chọn gói"}
                  </button>
                </article>
              );
            })}
          </div>
          {paid ? (
            <p className="payment-empty">Bạn đang có gói trả phí. Có thể mua gói mới khi gói hiện tại hết hạn.</p>
          ) : null}
        </section>
      )}

      <section className="data-panel payment-history" aria-busy={busy} aria-labelledby="payment-history-title">
        <h2 id="payment-history-title">Lịch sử thanh toán</h2>
        {error && !showPlans && !qrOrder ? <p className="mutation-error" role="alert">{error}</p> : null}
        {!data.orders.length && <p className="payment-empty">Chưa có đơn thanh toán.</p>}
        <ul>
          {data.orders.map((order) => {
            const phase = paymentOrderPhase(order, now);
            const pending = phase === "pending";
            return (
              <li key={order.id}>
                <PaymentPhaseIcon phase={phase} />
                <div>
                  <strong>
                    #{order.order_code} · {TIER_NAMES[order.tier]} · {formatVnd(order.amount)}
                  </strong>
                  <p>
                    {new Date(order.created_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                    {pending ? (
                      <>
                        {" · Hết hạn sau "}
                        <b role="timer" aria-live="off">{formatPaymentCountdown(paymentSecondsLeft(order, now))}</b>
                      </>
                    ) : null}
                    {phase === "review" ? " · vui lòng liên hệ hỗ trợ kèm mã đơn" : ""}
                  </p>
                </div>
                {pending ? (
                  <button
                    type="button"
                    className="payment-reopen"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setQrOrderId(order.id);
                    }}
                  >
                    <Icon name="qr" /> Mở lại mã QR
                  </button>
                ) : (
                  <span className={`payment-status tone-${PHASE_TONE[phase]}`}>{PAYMENT_ORDER_PHASE_LABELS[phase]}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {confirmPlan ? (
        <ConfirmPaymentDialog
          plan={confirmPlan}
          busy={busy}
          error={error}
          promoError={promoError}
          replacesOpenLink={Boolean(open)}
          onPromoChange={() => setPromoError("")}
          onBack={() => {
            setError("");
            setPromoError("");
            setConfirmPlan(null);
          }}
          onConfirm={(promo) => void checkout(confirmPlan, promo)}
        />
      ) : null}
      {qrOrder ? (
        <QrPaymentDialog
          key={qrOrder.id}
          order={qrOrder}
          now={now}
          busy={busy}
          error={error}
          onCheck={async () => {
            const next = await run(() => paymentOrderAction(qrOrder.id, "refresh"));
            return next?.orders.find((order) => order.id === qrOrder.id) ?? null;
          }}
          onCancel={() =>
            void run(() => paymentOrderAction(qrOrder.id, "cancel")).then((next) => {
              if (next) setQrOrderId(null);
            })
          }
          onClose={() => {
            setError("");
            setQrOrderId(null);
          }}
        />
      ) : null}
    </>
  );
}

function FeatureList({ items }: { items: readonly string[] }) {
  return (
    <ul className="payment-features">
      {items.map((item) => (
        <li key={item}>
          <Icon name="check" /> {item}
        </li>
      ))}
    </ul>
  );
}
