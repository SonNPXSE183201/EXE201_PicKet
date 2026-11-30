import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { picketApi } from "@/core/api/client";
import { routes } from "@/core/navigation/routes";
import { useAuth } from "@/features/auth/auth-context";
import { validateEmail } from "@/features/auth/auth-errors";
import {
  AuthButton,
  AuthCard,
  AuthError,
  AuthFieldRow,
  AuthFooterPrompt,
  AuthHero,
  AuthHint,
  AuthPage,
  MethodChips,
} from "@/features/auth/auth-figma";
import { emailResetDelivery } from "@/features/auth/email-code-delivery";
import { invalidLocalPhoneMessage, sanitizeLocalPhoneInput, vietnamPhonePrefix, vietnamPhoneToE164 } from "@/features/auth/phone-input";
import { startAndAwaitDelivery } from "@/features/auth/phone-signup-session";
import { phoneReset } from "@/features/auth/phone-signup-store";
import { shownSignupMethod, type SignupMethod } from "@/features/auth/signup-channels";
import { emailResetStartErrorMessage, phoneResetSendErrorMessage } from "@/features/auth/signup-errors";
import { useSignupMethods } from "@/features/auth/signup-verification-store";

const methodLabels: Record<SignupMethod, string> = { email: "Email", phone: "Số điện thoại" };

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === "number" ? status : 0;
}

/**
 * Password recovery with a 6-digit code, laid out like sign-up and offering the
 * channels admins switched on. The server first checks that an account uses the
 * email or number (404 is shown here), then the code goes out: email through
 * Supabase, SMS through Firebase. Code → new password → the app (email) or sign-in (SMS).
 */
export default function ForgotPasswordScreen() {
  const { configured, sendPasswordResetCode } = useAuth();
  const { methods } = useSignupMethods();
  const [method, setMethod] = useState<SignupMethod>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const starting = useRef(false);
  const [message, setMessage] = useState<string | null>(
    configured ? null : "Đăng nhập chưa sẵn sàng. Bạn vẫn có thể sử dụng trên thiết bị.",
  );
  const activeMethod = shownSignupMethod(method, methods);
  // Firebase checks the device before sending (can take a while on a slow network).
  const [slowSend, setSlowSend] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlowSend(true), 5_000);
    return () => {
      clearTimeout(timer);
      setSlowSend(false);
    };
  }, [busy]);
  // A channel refresh must not switch the form while the user is typing.
  if (activeMethod !== method) setMethod(activeMethod);

  function changeMethod(next: SignupMethod) {
    setMethod(next);
    setInvalid(false);
    setMessage(null);
  }

  async function submitEmail(destination: string) {
    setBusy(true);
    try {
      // Only an address the server found an account for gets a code.
      const api = picketApi;
      if (!api) throw new Error("API unavailable");
      await api.emailResetStart(destination);
    } catch (error) {
      setInvalid(statusOf(error) === 404 || statusOf(error) === 400);
      setMessage(emailResetStartErrorMessage(error));
      setBusy(false);
      running.current = false;
      return;
    }
    setBusy(false);
    // Open the code screen at once; it shows "sending" and any send error with "Đổi email".
    emailResetDelivery.start(destination, sendPasswordResetCode);
    router.push(routes.verifyCode("email", destination, "reset"));
    // running stays set until this screen is focused again (no double push).
  }

  async function submitPhone(destination: string) {
    setBusy(true);
    starting.current = true;
    try {
      // reset-start (account check, limits) must pass before Firebase sends. The code screen
      // opens only once the SMS went out; a failed send stays here with the error popup.
      const outcome = await startAndAwaitDelivery(phoneReset, destination);
      starting.current = false;
      if (outcome.status === "sent") {
        router.push(routes.verifyCode("phone", destination, "reset"));
        return;
      }
      if (outcome.status === "failed") {
        setInvalid(statusOf(outcome.error) === 404);
        setMessage(phoneResetSendErrorMessage(outcome.error));
      }
    } catch (error) {
      setInvalid(statusOf(error) === 404);
      setMessage(phoneResetSendErrorMessage(error));
    } finally {
      starting.current = false;
      setBusy(false);
    }
    running.current = false;
  }

  function submit() {
    if (running.current || !configured) return;
    let destination: string;
    if (activeMethod === "phone") {
      const e164 = vietnamPhoneToE164(phone);
      if (!e164) {
        setInvalid(true);
        return setMessage(invalidLocalPhoneMessage);
      }
      destination = e164;
    } else {
      const issue = validateEmail(email);
      if (issue) {
        setInvalid(true);
        return setMessage(issue);
      }
      destination = email.trim().toLowerCase();
    }
    running.current = true;
    setInvalid(false);
    setMessage(null);
    void (activeMethod === "phone" ? submitPhone(destination) : submitEmail(destination));
  }

  // Back from the code screen ("Đổi số" / "Đổi email" or the system back): allow a new send.
  // Leaving while reset-start is pending abandons it: no SMS, no code screen pushed later.
  useFocusEffect(useCallback(() => {
    running.current = false;
    setBusy(false);
    return () => {
      if (starting.current) phoneReset.reset();
    };
  }, []));

  return (
    <AuthPage
      footer={<AuthFooterPrompt prompt="Nhớ mật khẩu?" action="Đăng nhập" onPress={() => router.replace(routes.login)} />}
    >
      <AuthHero
        title={["Quên", "mật khẩu"]}
        subtitle={activeMethod === "phone" ? "Nhập số điện thoại đã đăng ký để nhận mã 6 số qua SMS." : "Nhập email đã đăng ký để nhận mã 6 số."}
      />
      {methods.length > 1 && (
        <MethodChips
          disabled={busy}
          onChange={changeMethod}
          options={methods.map((value) => ({ value, label: methodLabels[value] }))}
          value={activeMethod}
        />
      )}
      <AuthCard>
        {activeMethod === "phone" ? (
          <AuthFieldRow
            autoComplete="tel-national"
            editable={!busy}
            invalid={invalid}
            keyboardType="phone-pad"
            label="Số điện thoại"
            onChangeText={(value) => {
              setPhone(sanitizeLocalPhoneInput(value));
              setInvalid(false);
            }}
            onSubmitEditing={submit}
            phonePrefix={vietnamPhonePrefix}
            placeholder="912 345 678"
            textContentType="telephoneNumber"
            value={phone}
          />
        ) : (
          <AuthFieldRow
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            editable={!busy}
            icon="email-outline"
            invalid={invalid}
            keyboardType="email-address"
            label="Email"
            onChangeText={(value) => {
              setEmail(value);
              setInvalid(false);
            }}
            onSubmitEditing={submit}
            placeholder="ban@email.com"
            textContentType="emailAddress"
            value={email}
          />
        )}
      </AuthCard>
      <AuthError onDismiss={() => setMessage(null)}>{message}</AuthError>
      <AuthButton busy={busy} disabled={busy || !configured} label="Gửi mã xác thực" onPress={submit} />
      {busy && activeMethod === "phone" ? <AuthHint icon="message-text-outline">{slowSend ? "Đang xác minh thiết bị trước khi gửi SMS…" : "Đang gửi mã…"}</AuthHint> : null}
    </AuthPage>
  );
}
