/**
 * Sign-up and SMS recovery codes are valid for 5 minutes from the moment they were sent;
 * "Gửi lại mã" opens only once the code has expired (the new code replaces the old one).
 * Same rule as the mobile app; the API enforces the SMS window on the Firebase proof and
 * Supabase Auth's "Email OTP expiration" setting enforces the email one.
 */
export const OTP_LIFETIME_SECONDS = 300;
export const OTP_EXPIRED_MESSAGE = "Mã đã hết hạn. Hãy gửi lại mã.";

/** The code shown on screen has expired (or none was sent): lock the boxes, allow a resend. */
export function otpExpired(secondsLeft: number): boolean {
  return secondsLeft <= 0;
}
