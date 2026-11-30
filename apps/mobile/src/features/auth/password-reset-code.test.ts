import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { requiresPasswordReset } from "./password-setup-gate";
import { emailNotRegisteredMessage, emailResetStartErrorMessage, phoneNotRegisteredMessage, phoneResetSendErrorMessage } from "./signup-errors";

const read = (path: string) => readFileSync(resolve("src", path), "utf8");
const apiError = (status: number, message = "") => Object.assign(new Error(message), { status });

test("recovery says when no account uses the email or number", () => {
  assert.equal(emailResetStartErrorMessage(apiError(404)), emailNotRegisteredMessage);
  assert.equal(phoneResetSendErrorMessage(apiError(404)), phoneNotRegisteredMessage);
  assert.equal(emailResetStartErrorMessage(apiError(400)), "Email không hợp lệ.");
  assert.match(emailResetStartErrorMessage(apiError(403)), /tạm tắt/);
  assert.match(emailResetStartErrorMessage(apiError(429)), /quá nhanh/);
  // No answer from the API: nothing is sent, because the address was not checked.
  assert.match(emailResetStartErrorMessage(new TypeError("Network request failed")), /kết nối/);
});

test("the new-password gate holds only the owner who entered a recovery code", () => {
  const session = { user: { id: "u1" } };
  assert.equal(requiresPasswordReset(session, "u1"), true);
  assert.equal(requiresPasswordReset(session, "u2"), false);
  assert.equal(requiresPasswordReset(null, "u1"), false);
  assert.equal(requiresPasswordReset(session, null), false);
});

test("forgot password sends a 6-digit code after the account check, never a link", () => {
  const screen = read("app/(auth)/forgot-password.tsx");
  assert.doesNotMatch(screen, /Nếu email|hướng dẫn đặt lại|requestPasswordReset/);
  assert.match(screen, /emailResetStart\(destination\)[\s\S]*emailResetDelivery\.start\(destination, sendPasswordResetCode\)/);
  assert.match(screen, /routes\.verifyCode\("email", destination, "reset"\)/);
  assert.match(screen, /routes\.verifyCode\("phone", destination, "reset"\)/);
  // Same channels as sign-up (admin settings) and the same Figma components.
  assert.match(screen, /useSignupMethods\(\)/);
  assert.match(screen, /<AuthPage[\s\S]*<AuthHero[\s\S]*<AuthCard>[\s\S]*<AuthFieldRow/);
  assert.doesNotMatch(screen, /AuthScreen|PrimaryButton/);

  const auth = read("features/auth/auth-context.tsx");
  assert.doesNotMatch(auth, /resetPasswordForEmail/);
  assert.match(auth, /async sendPasswordResetCode\(email\)[\s\S]*?shouldCreateUser: false/);

  const verify = read("app/(auth)/verify-code.tsx");
  assert.match(verify, /verifyPasswordResetCode\(destination, code\)/);

  const root = read("app/_layout.tsx");
  assert.match(root, /if \(passwordResetRequired\)[\s\S]*<CreatePasswordScreen purpose="reset" \/>/);
});
