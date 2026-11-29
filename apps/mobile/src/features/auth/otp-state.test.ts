import assert from "node:assert/strict";
import test from "node:test";

import { createEmailCodeDelivery, emailCodeSentAtFor } from "./email-code-delivery";
import {
  canResendOtp,
  formatCountdown,
  initialOtpState,
  isOtpExpired,
  otpExpiredMessage,
  otpLifetimeMs,
  otpMaxAttempts,
  otpReducer,
  otpSecondsLeft,
} from "./otp-state";

test("a code lives 5 minutes from when it was sent", () => {
  assert.equal(otpLifetimeMs, 300_000);
  assert.equal(otpSecondsLeft(null, 5_000), null, "no countdown before the code went out");
  assert.equal(otpSecondsLeft(1_000, 1_000), 300);
  assert.equal(formatCountdown(otpSecondsLeft(1_000, 1_500) ?? 0), "5:00");
  assert.equal(formatCountdown(otpSecondsLeft(1_000, 2_000) ?? 0), "4:59");
  assert.equal(formatCountdown(otpSecondsLeft(1_000, 241_000) ?? 0), "1:00");
  assert.equal(formatCountdown(otpSecondsLeft(1_000, 242_000) ?? 0), "0:59");
  assert.equal(isOtpExpired(1_000, 300_999), false);
  assert.equal(isOtpExpired(1_000, 301_000), true);
  assert.equal(isOtpExpired(null, 1e12), false);
});

test("resend opens only when the code expired or nothing was sent", () => {
  const sentAt = 1_000;
  assert.equal(canResendOtp({ delivery: "ready", resending: false, sentAt, now: sentAt + 299_000 }), false);
  assert.equal(canResendOtp({ delivery: "ready", resending: false, sentAt, now: sentAt + otpLifetimeMs }), true);
  assert.equal(canResendOtp({ delivery: "ready", resending: true, sentAt, now: sentAt + otpLifetimeMs }), false, "one resend at a time");
  assert.equal(canResendOtp({ delivery: "sending", resending: false, sentAt, now: sentAt + otpLifetimeMs }), false);
  assert.equal(canResendOtp({ delivery: "failed", resending: false, sentAt: null, now: 0 }), true, "a failed send can be retried at once");
  assert.equal(canResendOtp({ delivery: "ready", resending: false, sentAt: null, now: 0 }), true, "unknown send time");
});

test("an expired code locks the boxes until a new code arrives", () => {
  let state = otpReducer(initialOtpState(), { type: "input", value: "123" });
  state = otpReducer(state, { type: "expired", message: otpExpiredMessage });
  assert.equal(state.status, "locked");
  assert.equal(state.message, "Mã đã hết hạn. Hãy gửi lại mã.");
  assert.equal(otpReducer(state, { type: "submit" }), state);
  state = otpReducer(state, { type: "resent" });
  assert.deepEqual(state, initialOtpState());
});

test("wrong attempts are capped per code", () => {
  let state = otpReducer(initialOtpState(), { type: "input", value: "000000" });
  for (let i = 0; i < otpMaxAttempts; i++) {
    state = otpReducer(otpReducer(state, { type: "submit" }), { type: "wrongCode" });
  }
  assert.equal(state.status, "locked");
  assert.equal(otpReducer(state, { type: "submit" }), state, "no more tries for this code");
});

test("email delivery records when each code was sent; a failed resend keeps the old time", async () => {
  let clock = 10_000;
  const delivery = createEmailCodeDelivery(() => clock);
  delivery.start("a@picket.test", async () => undefined);
  assert.equal(emailCodeSentAtFor(delivery.snapshot(), "a@picket.test"), null, "not sent yet");
  clock = 12_000;
  await delivery.delivered();
  assert.equal(emailCodeSentAtFor(delivery.snapshot(), "a@picket.test"), 12_000, "window starts when the code went out");
  assert.equal(emailCodeSentAtFor(delivery.snapshot(), "b@picket.test"), null);

  clock = 80_000;
  delivery.start("a@picket.test", async () => undefined);
  assert.equal(delivery.snapshot().sentAt, 12_000, "the old code still counts while the resend runs");
  await delivery.delivered();
  assert.equal(delivery.snapshot().sentAt, 80_000, "a new code restarts the window");

  clock = 200_000;
  delivery.start("a@picket.test", () => Promise.reject(new Error("rate limited")));
  await delivery.delivered();
  assert.equal(delivery.snapshot().sentAt, 80_000);
  delivery.reset();
  assert.equal(delivery.snapshot().sentAt, null);
});
