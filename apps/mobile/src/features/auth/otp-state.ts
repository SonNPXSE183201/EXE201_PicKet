export const otpLength = 6;
/**
 * A sign-up / SMS recovery code is valid for 5 minutes from the moment it was sent,
 * and "Gửi lại mã" opens only once it has expired (a new code replaces the old one).
 * The API enforces the SMS window (plus delivery grace) on the Firebase proof;
 * Supabase Auth's "Email OTP expiration" setting enforces the email one.
 */
export const otpLifetimeMs = 300_000;
/** Local guard per code; Supabase and Firebase also limit attempts on their side. */
export const otpMaxAttempts = 5;
export const otpExpiredMessage = "Mã đã hết hạn. Hãy gửi lại mã.";

export type OtpState = {
  code: string;
  attemptsLeft: number;
  status: "editing" | "verifying" | "verified" | "locked";
  error: "wrong" | "expired" | "other" | null;
  message: string | null;
};

export type OtpAction =
  | { type: "input"; value: string }
  | { type: "submit" }
  | { type: "wrongCode" }
  | { type: "expired"; message: string }
  | { type: "failed"; message: string }
  | { type: "verified" }
  /** A new code was sent: fresh boxes and attempts for that code. */
  | { type: "resent" };

export function initialOtpState(): OtpState {
  return { code: "", attemptsLeft: otpMaxAttempts, status: "editing", error: null, message: null };
}

export function sanitizeOtpInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, otpLength);
}

export function canSubmitOtp(state: OtpState): boolean {
  return state.status === "editing" && state.code.length === otpLength;
}

/**
 * Auto-submit when the 6th digit arrives (typing, paste or SMS autofill), once per
 * code: a code that was already auto-submitted and refused is not sent again by
 * itself (the user edits it or taps "Xác thực"). Waits until the code was sent.
 */
export function shouldAutoSubmitOtp(state: OtpState, deliveryReady: boolean, lastAutoSubmitted: string | null): boolean {
  return deliveryReady && canSubmitOtp(state) && state.code !== lastAutoSubmitted;
}

export function otpReducer(state: OtpState, action: OtpAction): OtpState {
  switch (action.type) {
    case "input":
      if (state.status === "verifying" || state.status === "verified") return state;
      return { ...state, code: sanitizeOtpInput(action.value), error: state.status === "locked" ? state.error : null, message: state.status === "locked" ? state.message : null };
    case "submit":
      return canSubmitOtp(state) ? { ...state, status: "verifying", error: null, message: null } : state;
    case "wrongCode": {
      if (state.status !== "verifying") return state;
      const attemptsLeft = Math.max(0, state.attemptsLeft - 1);
      return { ...state, attemptsLeft, status: attemptsLeft === 0 ? "locked" : "editing", error: "wrong", message: null };
    }
    case "expired":
      return state.status === "verified" ? state : { ...state, status: "locked", error: "expired", message: action.message };
    case "failed":
      return state.status === "verified" ? state : { ...state, status: state.status === "locked" ? "locked" : "editing", error: "other", message: action.message };
    case "verified":
      return { ...state, status: "verified", error: null, message: null };
    case "resent":
      return state.status === "verified" ? state : initialOtpState();
  }
}

/** Seconds until the code sent at `sentAt` expires (0 = expired); null before any code was sent. */
export function otpSecondsLeft(sentAt: number | null, now: number): number | null {
  if (sentAt === null) return null;
  return Math.max(0, Math.ceil((sentAt + otpLifetimeMs - now) / 1000));
}

export function isOtpExpired(sentAt: number | null, now: number): boolean {
  return otpSecondsLeft(sentAt, now) === 0;
}

/**
 * "Gửi lại mã" is available when no send is running and either the last send failed
 * (nothing went out), the current code expired, or the send time is unknown.
 */
export function canResendOtp(input: { delivery: "sending" | "ready" | "failed"; resending: boolean; sentAt: number | null; now: number }): boolean {
  if (input.resending || input.delivery === "sending") return false;
  if (input.delivery === "failed" || input.sentAt === null) return true;
  return isOtpExpired(input.sentAt, input.now);
}

export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
