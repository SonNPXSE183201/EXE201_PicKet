"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PicketApiClient } from "@picket/api-client";

import { createClient } from "@/core/supabase/client";
import { CreatePasswordForm } from "@/features/auth/components/create-password-form";
import { cancelPendingEmailSignup, pendingSignupToken } from "@/features/auth/email-signup-cancel";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

/** `pendingSignup`: an email OTP sign-up without a password yet (the account is not finished). */
export function CreatePasswordPageForm({ pendingSignup = false }: { pendingSignup?: boolean }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const api = useMemo(() => new PicketApiClient(apiBaseUrl), []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(password: string) {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.updateUser({ password, data: { password_setup_required: false } });
      if (error) {
        setMessage(error.code === "weak_password"
          ? "Mật khẩu chưa đủ mạnh. Hãy dùng mật khẩu khác."
          : "Chưa lưu được mật khẩu. Vui lòng thử lại.");
        setBusy(false);
        return;
      }
      // The access token still carries the old metadata; refresh it before the proxy checks again.
      await supabase.auth.refreshSession().catch(() => undefined);
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setMessage("Không thể kết nối. Kiểm tra mạng rồi thử lại.");
      setBusy(false);
    }
  }

  /** Leaving an unfinished email sign-up deletes that account (server-side, only while pending). */
  async function signOut() {
    setBusy(true);
    const session = await supabase.auth.getSession().then(({ data }) => data.session, () => null);
    await cancelPendingEmailSignup({
      pendingAccessToken: pendingSignupToken(session),
      cancel: (token) => api.emailSignupCancel(token),
      signOut: () => supabase.auth.signOut(),
    }).catch(() => undefined);
    router.replace(pendingSignup ? "/register" : "/login");
    router.refresh();
  }

  return (
    <CreatePasswordForm busy={busy} message={message} onSubmit={save}
      footer={<button className="pa-link" type="button" onClick={signOut} disabled={busy}>{pendingSignup ? "Hủy đăng ký" : "Dùng tài khoản khác"}</button>} />
  );
}
