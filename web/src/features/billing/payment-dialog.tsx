"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import {
  formatPaymentCountdown,
  formatVnd,
  paymentOrderPhase,
  paymentSecondsLeft,
  type PaymentOrder,
} from "@picket/domain";
import { Icon } from "@/core/ui/workspace-icon";
import { TIER_NAMES, periodLabel, vietQrTransferContent, type CatalogPlan } from "./billing-plans";
import { pendingPaymentCheckMessage } from "./payment-feedback";

/**
 * A modal `<dialog>`: everything behind it is inert. Escape and backdrop clicks
 * are ignored, so the payment can only be left through the dialog's own buttons.
 */
function ModalDialog({
  labelledBy,
  onClose,
  children,
}: {
  labelledBy: string;
  /** Shows the round close button; the order itself is left untouched. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="payment-dialog"
      aria-labelledby={labelledBy}
      onCancel={(event) => event.preventDefault()}
    >
      {onClose ? (
        <button type="button" className="payment-dialog-close" aria-label="Đóng" onClick={onClose}>
          <Icon name="close" />
        </button>
      ) : null}
      {children}
    </dialog>
  );
}

export function ConfirmPaymentDialog({
  plan,
  busy,
  error,
  promoError,
  replacesOpenLink,
  onPromoChange,
  onBack,
  onConfirm,
}: {
  plan: CatalogPlan;
  busy: boolean;
  error: string;
  promoError: string;
  replacesOpenLink: boolean;
  onPromoChange: () => void;
  onBack: () => void;
  onConfirm: (code: string | undefined) => void;
}) {
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const validCode = !code || /^[A-Z0-9_-]{3,32}$/.test(code);
  const name = TIER_NAMES[plan.tier];
  const period = periodLabel(plan.months);
  return (
    <ModalDialog labelledBy="payment-confirm-title">
      <div className="payment-dialog-head">
        <div>
          <h2 id="payment-confirm-title">Xác nhận thanh toán</h2>
          <p>
            Bạn sắp thanh toán {formatVnd(plan.amount)} cho {name}. Gói sẽ được kích hoạt sau khi
            nhà cung cấp xác nhận.
          </p>
        </div>
      </div>
      <dl className="payment-order-lines">
        <div>
          <dt>{name} · 1 {period}</dt>
          <dd>{formatVnd(plan.list_amount ?? plan.amount)}</dd>
        </div>
        {plan.promotion && plan.list_amount ? (
          <div>
            <dt>Ưu đãi {plan.promotion.name} (-{plan.promotion.percent}%)</dt>
            <dd>-{formatVnd(plan.list_amount - plan.amount)}</dd>
          </div>
        ) : null}
        <div className="is-total">
          <dt>Tổng thanh toán hôm nay</dt>
          <dd>{formatVnd(plan.amount)}</dd>
        </div>
      </dl>
      <label className="payment-code-field">
        <span>Mã ưu đãi (nếu có)</span>
        <input
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase().trim());
            onPromoChange();
          }}
          maxLength={32}
          autoComplete="off"
          aria-invalid={!validCode || !!promoError}
          aria-describedby={!validCode ? "payment-code-format-error" : promoError ? "payment-code-error" : undefined}
          placeholder="VD: PICKET10"
        />
        {code && validCode ? <small>Giá sau mã ưu đãi hiển thị cùng mã QR.</small> : null}
        {!validCode ? <small id="payment-code-format-error" role="alert">Mã gồm 3–32 ký tự chữ, số, gạch dưới hoặc gạch ngang.</small> : null}
        {validCode && promoError ? <small id="payment-code-error" role="alert">{promoError}</small> : null}
      </label>
      <label className="payment-agree">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span>
          Tôi đồng ý với{" "}
          <a href="https://picketfinance.com/terms.html" target="_blank" rel="noopener noreferrer">
            điều khoản thanh toán
          </a>
          . Gói trả trước, không tự động gia hạn.
        </span>
      </label>
      {replacesOpenLink ? (
        <p className="payment-dialog-note">
          Mã thanh toán đang mở sẽ bị hủy. Mỗi lần mua dùng một mã mới có hạn 15 phút.
        </p>
      ) : null}
      {error ? <p className="payment-dialog-error" role="alert">{error}</p> : null}
      <div className="payment-dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onBack}>
          Quay lại
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy || !agreed || !validCode}
          onClick={() => onConfirm(code || undefined)}
        >
          {busy ? "Đang tạo mã…" : "Xác nhận"}
        </button>
      </div>
    </ModalDialog>
  );
}

function useQrImage(value: string | null): string {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!value) return;
    let live = true;
    QRCode.toDataURL(value, { errorCorrectionLevel: "M", margin: 2, width: 480 })
      .then((url) => live && setSrc(url))
      .catch(() => live && setSrc(""));
    return () => {
      live = false;
    };
  }, [value]);
  return value ? src : "";
}

function PaymentQr({ src }: { src: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- generated data URL, nothing to optimize.
    <img className="payment-qr" src={src} width={240} height={240} alt="Mã VietQR để thanh toán" />
  ) : (
    <div className="payment-qr is-loading" aria-hidden="true" />
  );
}

export function QrPaymentDialog({
  order,
  now,
  busy,
  error,
  onCheck,
  onCancel,
  onClose,
}: {
  order: PaymentOrder;
  now: number;
  busy: boolean;
  error: string;
  onCheck: () => Promise<PaymentOrder | null>;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [acting, setActing] = useState<"cancel" | "check">("check");
  const [checkMessage, setCheckMessage] = useState("");
  const qrSrc = useQrImage(order.qr_code);
  const transferContent = vietQrTransferContent(order.qr_code);
  const phase = paymentOrderPhase(order, now);
  const tierName = TIER_NAMES[order.tier];
  async function checkPayment() {
    setActing("check");
    setCheckMessage("");
    const checkedOrder = await onCheck();
    if (checkedOrder) setCheckMessage(pendingPaymentCheckMessage(checkedOrder) ?? "");
  }
  if (phase === "paid") {
    return (
      <ModalDialog labelledBy="payment-qr-title" onClose={onClose}>
        <div className="payment-dialog-head">
          <div>
            <h2 id="payment-qr-title">Thanh toán thành công</h2>
            <p>{tierName} đã được kích hoạt cho tài khoản của bạn. Cảm ơn bạn đã ủng hộ PicKet!</p>
          </div>
        </div>
        <div className="payment-dialog-actions">
          <button type="button" className="button primary" onClick={onClose}>Hoàn tất</button>
        </div>
      </ModalDialog>
    );
  }
  if (phase !== "pending" && phase !== "verifying") {
    const review = phase === "review";
    return (
      <ModalDialog labelledBy="payment-qr-title" onClose={onClose}>
        <div className="payment-dialog-head">
          <div>
            <h2 id="payment-qr-title">
              {review ? "Khoản tiền cần đối soát" : phase === "cancelled" ? "Đã hủy thanh toán" : "Mã thanh toán đã hết hạn"}
            </h2>
            <p>
              {review
                ? `Vui lòng liên hệ hỗ trợ kèm mã đơn #${order.order_code}.`
                : "Không có khoản tiền nào bị trừ. Bạn có thể chọn gói để tạo mã mới."}
            </p>
          </div>
        </div>
        <div className="payment-dialog-actions">
          <button type="button" className="button primary" onClick={onClose}>Đóng</button>
        </div>
      </ModalDialog>
    );
  }
  return (
    <ModalDialog labelledBy="payment-qr-title" onClose={onClose}>
      <div className="payment-dialog-head">
        <div>
          <h2 id="payment-qr-title">Quét mã để thanh toán</h2>
          <p>Mở ứng dụng ngân hàng hoặc ví điện tử và quét mã VietQR bên dưới.</p>
        </div>
      </div>
      <div className="payment-qr-body">
        <div className="payment-qr-column">
          <PaymentQr src={qrSrc} />
          {qrSrc ? (
            <a className="payment-qr-download" href={qrSrc} download={`picket-qr-${order.order_code}.png`}>
              <Icon name="download" /> Tải ảnh QR
            </a>
          ) : null}
        </div>
        <dl className="payment-order-lines">
          <div><dt>Gói</dt><dd>{tierName}</dd></div>
          <div><dt>Mã đơn</dt><dd>#{order.order_code}</dd></div>
          {transferContent ? (
            <div><dt>Nội dung thanh toán</dt><dd className="payment-transfer-content">{transferContent}</dd></div>
          ) : null}
          <div className="is-total"><dt>Số tiền</dt><dd>{formatVnd(order.amount)}</dd></div>
          <div>
            <dt>Hết hạn sau</dt>
            <dd role="timer" aria-live="off">
              {phase === "pending" ? formatPaymentCountdown(paymentSecondsLeft(order, now)) : "Đang kiểm tra…"}
            </dd>
          </div>
        </dl>
      </div>
      <p className="payment-dialog-note" aria-live="polite">
        {phase === "verifying"
          ? "Mã đã hết hạn. Đang kiểm tra lại với PayOS…"
          : "Giữ cửa sổ này mở. Gói được kích hoạt tự động ngay khi hệ thống nhận được tiền."}
        {!order.qr_code && order.checkout_url ? (
          <>
            {" "}
            <a href={order.checkout_url} target="_blank" rel="noopener noreferrer">
              Mở trang thanh toán PayOS
            </a>
          </>
        ) : null}
      </p>
      {error ? <p className="payment-dialog-error" role="alert">{error}</p> : null}
      {checkMessage ? <p className="payment-check-status" role="status" aria-live="polite">{checkMessage}</p> : null}
      <div className="payment-dialog-actions payment-qr-actions">
        <button
          type="button"
          className="button secondary payment-qr-cancel"
          disabled={busy}
          onClick={() => {
            setActing("cancel");
            onCancel();
          }}
        >
          {busy && acting === "cancel" ? "Đang hủy…" : "Hủy thanh toán"}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() => void checkPayment()}
        >
          {busy && acting === "check" ? "Đang kiểm tra…" : "Kiểm tra thanh toán"}
        </button>
      </div>
    </ModalDialog>
  );
}
