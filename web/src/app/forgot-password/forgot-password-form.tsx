"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { ConfirmationResult, User } from "firebase/auth";
import { PicketApiClient } from "@picket/api-client";
import { normalizePhoneNumber } from "@picket/domain";

import type { FirebaseWebConfig } from "@/core/firebase/config";
import { createClient } from "@/core/supabase/client";
import { useTurnstileGate } from "@/core/security/turnstile-widget";
import { AdminIcon } from "@/features/admin/ui/admin-icon";
import { CreatePasswordForm } from "@/features/auth/components/create-password-form";
import { StackedField } from "@/features/auth/components/paper-fields";
import { VerifyCodeForm } from "@/features/auth/components/verify-code-form";
import { emailResetStartErrorMessage } from "@/features/auth/email-signup-errors";
import { OTP_LIFETIME_SECONDS } from "@/features/auth/otp-window";
import { confirmPhoneCode, discardFirebaseUser, sendPhoneCode } from "@/features/auth/firebase-phone";
import { firebasePhoneErrorMessage, phoneResetErrorMessage, phoneResetRestartsFromPhone, phoneResetStartErrorMessage } from "@/features/auth/phone-signup-errors";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
type Mode = "email" | "phone";
type Step = "details" | "code" | "password" | "done";
type Notice = { text: string; info?: boolean } | null;

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === "number" ? status : 0;
}

/** Supabase `updateUser` failures on the new-password step (email recovery). */
function newPasswordErrorMessage(error: { code?: string; status?: number }): string {
  if (error.code === "same_password") return "Mật khẩu mới phải khác mật khẩu cũ.";
  if (error.code === "weak_password") return "Mật khẩu cần ít nhất 12 ký tự, gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.";
  if (error.status === 429) return "Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.";
  return "Không thể đặt lại mật khẩu. Hãy gửi lại mã rồi thử lại.";
}

/* Figma › Web › 28 Quên mật khẩu. Both channels follow the sign-up screens: the PicKet API checks
   that an account uses the email or number (and says so when none does), a 6-digit code goes out,
   the code is entered on the sign-up code screen, then the new password.
   - Email: Supabase sign-in code (no account created) → signed in → updateUser → dashboard.
   - SMS (enabled by admins, Firebase configured): reset-start → Firebase code → reset → sign in. */
export function ForgotPasswordForm({ siteKey, firebase, emailEnabled = true }: { siteKey?: string; firebase?: FirebaseWebConfig; emailEnabled?: boolean }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const api = useMemo(() => new PicketApiClient(apiBaseUrl), []);
  const gate = useTurnstileGate(siteKey);
  const smsReady = !!firebase;
  const [mode, setMode] = useState<Mode>(!emailEnabled && smsReady ? "phone" : "email");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>("details");
  const [destination, setDestination] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  // Seconds until the current code expires; "Gửi lại mã" opens at 0.
  const [cooldown, setCooldown] = useState(0);
  const recaptchaRef = useRef<HTMLDivElement>(null);
  const confirmation = useRef<ConfirmationResult | null>(null);
  const proof = useRef<{ idToken: string; user: User } | null>(null);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function choose(next: Mode) {
    if (next === mode || busy) return;
    setMode(next);
    setNotice(null);
  }

  /** The API checks the account and limits first; only then is the code sent. */
  async function sendCode(target: string): Promise<boolean> {
    if (mode === "email") {
      try {
        await api.emailResetStart(target);
      } catch (error) {
        setNotice({ text: emailResetStartErrorMessage(error) });
        return false;
      }
      try {
        const { error } = await supabase.auth.signInWithOtp({ email: target, options: { shouldCreateUser: false } });
        if (error) {
          setNotice({ text: error.status === 429 ? "Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại." : "Chưa gửi được mã. Hãy chờ rồi thử lại." });
          return false;
        }
      } catch {
        setNotice({ text: "Không thể kết nối. Kiểm tra mạng rồi thử lại." });
        return false;
      }
      setCooldown(OTP_LIFETIME_SECONDS);
      return true;
    }
    try {
      await api.phoneResetStart(target);
    } catch (error) {
      setNotice({ text: phoneResetStartErrorMessage(error) });
      return false;
    }
    try {
      confirmation.current = await sendPhoneCode(firebase!, target, recaptchaRef.current!);
      setCooldown(OTP_LIFETIME_SECONDS);
      return true;
    } catch (error) {
      setNotice({ text: firebasePhoneErrorMessage(error) });
      return false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    let target: string;
    if (mode === "email") {
      target = String(data.get("email") ?? "").trim().toLowerCase();
    } else {
      try {
        target = normalizePhoneNumber(String(data.get("phone") ?? ""));
      } catch {
        setNotice({ text: "Số điện thoại không hợp lệ." });
        return;
      }
    }
    setBusy(true);
    setNotice(null);
    const blocked = await gate.check();
    if (blocked) setNotice({ text: blocked });
    else if (await sendCode(target)) {
      setDestination(target);
      setStep("code");
    }
    setBusy(false);
  }

  async function verifyCode(code: string) {
    if (!/^\d{6}$/.test(code)) return setNotice({ text: mode === "email" ? "Nhập đủ 6 chữ số trong email." : "Nhập đủ 6 chữ số trong tin nhắn." });
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "email") {
        const email = destination;
        const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
        if (error) {
          setNotice({ text: "Mã xác minh không đúng hoặc đã hết hạn." });
          return;
        }
      } else {
        if (!confirmation.current) return setNotice({ text: "Phiên xác minh đã hết hạn. Hãy gửi lại mã." });
        proof.current = await confirmPhoneCode(confirmation.current, code);
      }
      setStep("password");
    } catch (error) {
      setNotice({ text: mode === "email" ? "Không thể kết nối. Kiểm tra mạng rồi thử lại." : firebasePhoneErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || cooldown) return;
    setBusy(true);
    setNotice(null);
    const blocked = await gate.check();
    if (blocked) setNotice({ text: blocked });
    else if (await sendCode(destination)) setNotice({ text: mode === "email" ? "Đã gửi mã mới. Kiểm tra hộp thư (cả thư mục spam)." : "Đã gửi mã mới qua SMS.", info: true });
    setBusy(false);
  }

  /** Back to the first step. Email: a session from the code is signed out; SMS: the Firebase user is discarded. */
  function restart(text: string | null = null) {
    if (proof.current) void discardFirebaseUser(firebase!, proof.current.user);
    if (mode === "email" && step === "password") void supabase.auth.signOut();
    confirmation.current = null;
    proof.current = null;
    setCooldown(0);
    setStep("details");
    setNotice(text ? { text } : null);
  }

  async function resetPassword(password: string) {
    setBusy(true);
    setNotice(null);
    if (mode === "email") {
      try {
        // Signed in by the email code: set the new password, then open the app.
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setNotice({ text: newPasswordErrorMessage(error) });
          setBusy(false);
          return;
        }
        router.replace("/dashboard");
        router.refresh();
      } catch {
        setNotice({ text: "Không thể kết nối. Kiểm tra mạng rồi thử lại." });
        setBusy(false);
      }
      return;
    }
    if (!proof.current) {
      setStep("code");
      setBusy(false);
      return setNotice({ text: "Phiên xác minh đã hết hạn. Hãy gửi lại mã." });
    }
    try {
      await api.phoneReset(destination, proof.current.idToken, password);
      // The Firebase user only proved the phone: sign it out and delete it, like sign-up does.
      await discardFirebaseUser(firebase!, proof.current.user);
      proof.current = null;
      confirmation.current = null;
      setStep("done");
    } catch (error) {
      const text = phoneResetErrorMessage(error);
      if (phoneResetRestartsFromPhone(error)) restart(text);
      else {
        if (statusOf(error) === 401) setStep("code");
        setNotice({ text });
      }
    } finally {
      setBusy(false);
    }
  }

  // One stable container for Firebase's invisible reCAPTCHA across all steps.
  return <>{content()}{smsReady && <div ref={recaptchaRef} className="pa-recaptcha" />}</>;

  function content() {
    const emailMode = mode === "email";
    if (step === "code") {
      return <VerifyCodeForm channel={mode} destination={destination} busy={busy} message={notice} cooldown={cooldown}
        onVerify={verifyCode} onResend={resend} change={() => restart()} extra={gate.widget} />;
    }
    if (step === "password") {
      return <CreatePasswordForm busy={busy} message={notice?.text ?? null} onSubmit={resetPassword}
        eyebrow="Khôi phục tài khoản" title="Đặt mật khẩu mới" copy="Mật khẩu mới sẽ thay cho mật khẩu cũ." submitLabel="Đặt lại mật khẩu"
        footer={<button className="pa-link" type="button" onClick={() => restart()} disabled={busy}><span aria-hidden="true">←</span>{emailMode ? "Đổi địa chỉ email" : "Đổi số điện thoại"}</button>} />;
    }
    if (step === "done") {
      return (
        <div className="pa-panel">
          <header className="pa-head">
            <p className="pa-eyebrow">Khôi phục tài khoản</p>
            <h1 className="pa-title">Đã đặt lại mật khẩu</h1>
          </header>
          <div className="pa-form-wrap">
            <p className="pa-message is-info" role="status">Đã đặt lại mật khẩu. Hãy đăng nhập bằng số điện thoại và mật khẩu mới.</p>
            <Link className="pa-btn" href="/login">Đăng nhập</Link>
          </div>
        </div>
      );
    }

    return (
      <div className="pa-panel">
        <header className="pa-head">
          <p className="pa-eyebrow">Hỗ trợ đăng nhập</p>
          <h1 className="pa-title">Quên mật khẩu?</h1>
          <p className="pa-copy">{emailMode ? "Nhập email đã đăng ký để nhận mã 6 số." : "Nhập số điện thoại đã đăng ký để nhận mã 6 số qua SMS."}</p>
        </header>
        {smsReady && emailEnabled && (
          <div className="pa-chips" role="group" aria-label="Cách khôi phục">
            <button type="button" aria-pressed={emailMode} onClick={() => choose("email")}>Email</button>
            <button type="button" aria-pressed={!emailMode} onClick={() => choose("phone")}>Số điện thoại</button>
          </div>
        )}
        <form className="pa-form-wrap" onSubmit={submit} aria-busy={busy} aria-describedby={notice ? "recovery-message" : undefined}>
          <div className="pa-card">
            {emailMode
              ? <StackedField key="email" icon="mail" label="Email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required placeholder="Email đã đăng ký" />
              : <StackedField key="phone" icon="message" label="Số điện thoại" name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="Số điện thoại đã đăng ký" />}
          </div>
          {notice && (
            <p className={`pa-message${notice.info ? " is-info" : ""}`} id="recovery-message" role={notice.info ? "status" : "alert"}>{notice.text}</p>
          )}
          {gate.widget}
          <button className="pa-btn" disabled={busy} type="submit">
            <AdminIcon name={emailMode ? "mail" : "message"} size={20} />
            {busy ? "Đang gửi mã..." : "Gửi mã xác minh"}
          </button>
          <Link className="pa-link" href="/login"><span aria-hidden="true">←</span>Quay lại đăng nhập</Link>
        </form>
        <p className="pa-note">Dữ liệu xác minh chỉ dùng để bảo vệ tài khoản.</p>
      </div>
    );
  }
}
