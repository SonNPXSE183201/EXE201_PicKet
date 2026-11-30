import { useSyncExternalStore } from "react";

import { timed } from "./perf-log";

/**
 * Email sign-up code send (Supabase signInWithOtp) tracked outside the screens,
 * so the OTP screen can open the moment the user taps "Gửi mã xác thực" and show
 * "sending", then the result or the error, while the request is in flight.
 */
export type EmailCodeStatus = "idle" | "sending" | "sent" | "failed";
export type EmailCodeSnapshot = {
  status: EmailCodeStatus;
  email: string | null;
  error: unknown;
  /** When the code that can be entered now was sent (its 5-minute window starts here). */
  sentAt: number | null;
};

export function createEmailCodeDelivery(now: () => number = Date.now) {
  let generation = 0;
  let snapshot: EmailCodeSnapshot = { status: "idle", email: null, error: null, sentAt: null };
  let delivering: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const set = (next: EmailCodeSnapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  return {
    snapshot(): EmailCodeSnapshot {
      return snapshot;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /**
     * Sends without waiting; failures land in the snapshot, never as a rejection.
     * A second tap while the same email is still sending is ignored (false).
     */
    start(email: string, send: (email: string) => Promise<void>): boolean {
      if (snapshot.status === "sending" && snapshot.email === email) return false;
      // A resend after a code already went out: if it fails, that code still works.
      const resend = snapshot.status === "sent" && snapshot.email === email;
      const previousSentAt = resend ? snapshot.sentAt : null;
      const current = ++generation;
      set({ status: "sending", email, error: null, sentAt: previousSentAt });
      delivering = timed("email-send", () => send(email)).then(
        () => {
          if (current === generation) set({ status: "sent", email, error: null, sentAt: now() });
        },
        (error: unknown) => {
          // "sent" with an error: the resend failed, the earlier code can still be entered.
          if (current === generation) set({ status: resend ? "sent" : "failed", email, error, sentAt: previousSentAt });
        },
      );
      return true;
    },
    /** Settles when the latest send has finished (never rejects). */
    delivered(): Promise<void> {
      return delivering;
    },
    /** "Đổi email" or leaving: a late result of the old send is ignored. */
    reset() {
      generation++;
      set({ status: "idle", email: null, error: null, sentAt: null });
    },
  };
}

export type EmailCodeDelivery = ReturnType<typeof createEmailCodeDelivery>;

/** Why the latest send for `email` failed, if it did (also a failed resend, see `start`). */
export function emailCodeErrorFor(snapshot: EmailCodeSnapshot, email: string): unknown {
  return snapshot.email === email ? snapshot.error : null;
}

/** When the current code for `email` was sent; null when unknown (no send tracked for it). */
export function emailCodeSentAtFor(snapshot: EmailCodeSnapshot, email: string): number | null {
  return snapshot.email === email ? snapshot.sentAt : null;
}

/** OTP screen state for `email`: a send for another address (or none) counts as already sent. */
export function emailCodeStateFor(snapshot: EmailCodeSnapshot, email: string): "sending" | "ready" | "failed" {
  if (snapshot.email !== email) return "ready";
  if (snapshot.status === "sending") return "sending";
  if (snapshot.status === "failed") return "failed";
  return "ready";
}

/** One email sign-up send at a time, shared by register → OTP. */
export const emailCodeDelivery = createEmailCodeDelivery();

/** One email password-recovery send at a time, shared by forgot-password → OTP. */
export const emailResetDelivery = createEmailCodeDelivery();

export function emailDelivery(purpose: "signup" | "reset"): EmailCodeDelivery {
  return purpose === "reset" ? emailResetDelivery : emailCodeDelivery;
}

export function useEmailCodeDelivery(purpose: "signup" | "reset" = "signup"): EmailCodeSnapshot {
  const delivery = emailDelivery(purpose);
  return useSyncExternalStore(delivery.subscribe, delivery.snapshot, delivery.snapshot);
}
