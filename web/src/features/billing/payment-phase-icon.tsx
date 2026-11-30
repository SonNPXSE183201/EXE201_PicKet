import Image from "next/image";
import type { PaymentOrderPhase } from "@picket/domain";

// Paper-cut illustrations in the app's paper-v3 style (generated in Figma
// "Picket – payment status assets"), one per order state.
const ART: Record<PaymentOrderPhase, string> = {
  pending: "/paper/payment/payment-pending-v1.webp",
  verifying: "/paper/payment/payment-verifying-v1.webp",
  review: "/paper/payment/payment-review-v1.webp",
  paid: "/paper/payment/payment-paid-v1.webp",
  expired: "/paper/payment/payment-expired-v1.webp",
  cancelled: "/paper/payment/payment-cancelled-v1.webp",
};

export function PaymentPhaseIcon({ phase }: { phase: PaymentOrderPhase }) {
  return (
    <span className="payment-history-icon" aria-hidden="true">
      <Image src={ART[phase]} alt="" width={48} height={48} />
    </span>
  );
}
