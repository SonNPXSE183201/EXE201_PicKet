import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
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
  ConsentCheckbox,
  MethodChips,
} from "@/features/auth/auth-figma";
import { emailCodeDelivery } from "@/features/auth/email-code-delivery";
import { invalidLocalPhoneMessage, sanitizeLocalPhoneInput, vietnamPhonePrefix, vietnamPhoneToE164 } from "@/features/auth/phone-input";
import { startAndAwaitDelivery } from "@/features/auth/phone-signup-session";
import { phoneSignup } from "@/features/auth/phone-signup-store";
import { shownSignupMethod, type SignupMethod } from "@/features/auth/signup-channels";
import { emailSignupStartBlockMessage, phoneSendErrorMessage } from "@/features/auth/signup-errors";
import { useSignupMethods } from "@/features/auth/signup-verification-store";

const termsUrl = "https://picketfinance.com/terms.html";
const privacyUrl = "https://picketfinance.com/privacy.html";

const methodLabels: Record<SignupMethod, string> = { email: "Email", phone: "Số điện thoại" };

/** OTP-first sign-up: verify the email or phone, then create the password. */
export default function RegisterScreen() {
  const { configured, sendEmailCode } = useAuth();
  const { methods } = useSignupMethods();
  const [method, setMethod] = useState<SignupMethod>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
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
  // Keep the method on screen as the choice: a channel refresh that offers the
  // default again must not switch the form while the user is typing.
  if (activeMethod !== method) setMethod(activeMethod);

  function changeMethod(next: SignupMethod) {
    setMethod(next);
    setInvalid(false);
    setMessage(null);
  }

  async function submit() {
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
    if (!consent) return setMessage("Hãy đồng ý với Điều khoản và Chính sách quyền riêng tư để tiếp tục.");
    running.current = true;
    setInvalid(false);
    setMessage(null);
    if (activeMethod === "email") {
      setBusy(true);
      try {
        // An address that already has an account must sign in instead of getting a code here.
        await picketApi?.emailSignupStart(destination);
      } catch (error) {
        const blocked = emailSignupStartBlockMessage(error);
        if (blocked) {
          setInvalid(true);
          setMessage(blocked);
          setBusy(false);
          running.current = false;
          return;
        }
      }
      setBusy(false);
      // Open the code screen at once; it shows "sending" and any send error with "Đổi email".
      emailCodeDelivery.start(destination, sendEmailCode);
      router.push(routes.verifyCode("email", destination));
      return; // running stays set until this screen is focused again (no double push).
    }
    setBusy(true);
    starting.current = true;
    try {
      // The API start (duplicate number, rate limits) must pass before Firebase sends an SMS.
      // The code screen opens only once the SMS went out (or Android verified instantly);
      // a failed send stays on this form with the error popup.
      const outcome = await startAndAwaitDelivery(phoneSignup, destination);
      starting.current = false;
      if (outcome.status === "sent") {
        router.push(routes.verifyCode("phone", destination));
        return;
      }
      if (outcome.status === "failed") setMessage(phoneSendErrorMessage(outcome.error));
    } catch (error) {
      setMessage(phoneSendErrorMessage(error));
    } finally {
      starting.current = false;
      setBusy(false);
    }
    running.current = false;
  }

  // Back from the code screen ("Đổi số" / "Đổi email" or the system back): allow a new send.
  // Leaving while the API start is pending abandons it: no SMS, no code screen pushed later.
  useFocusEffect(useCallback(() => {
    running.current = false;
    setBusy(false);
    return () => {
      if (starting.current) phoneSignup.reset();
    };
  }, []));

  return (
    <AuthPage
      footer={<AuthFooterPrompt prompt="Đã có tài khoản?" action="Đăng nhập" onPress={() => router.replace(routes.login)} />}
    >
      <AuthHero
        title={["Tài khoản", "mới"]}
        subtitle={activeMethod === "phone" ? "Đăng ký bằng số điện thoại." : "Đăng ký bằng email."}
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
            onSubmitEditing={() => void submit()}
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
            onSubmitEditing={() => void submit()}
            placeholder="ban@email.com"
            textContentType="emailAddress"
            value={email}
          />
        )}
      </AuthCard>
      <AuthError onDismiss={() => setMessage(null)}>{message}</AuthError>
      <ConsentCheckbox
        checked={consent}
        disabled={busy}
        onChange={(next) => {
          setConsent(next);
          if (next) setMessage(null);
        }}
        onOpenPrivacy={() => void WebBrowser.openBrowserAsync(privacyUrl).catch(() => undefined)}
        onOpenTerms={() => void WebBrowser.openBrowserAsync(termsUrl).catch(() => undefined)}
      />
      <AuthButton busy={busy} disabled={busy || !configured} label="Gửi mã xác thực" onPress={() => void submit()} />
      {busy && activeMethod === "phone" ? <AuthHint icon="message-text-outline">{slowSend ? "Đang xác minh thiết bị trước khi gửi SMS…" : "Đang gửi mã…"}</AuthHint> : null}
    </AuthPage>
  );
}
