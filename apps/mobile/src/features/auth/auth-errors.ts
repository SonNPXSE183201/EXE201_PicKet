import { AuthError } from "@supabase/supabase-js";

import { AuthCallbackError } from "@/features/auth/auth-callback";
import { passwordRuleChecks } from "@/features/auth/password-rules";

export function authErrorMessage(error: unknown): string {
  if (error instanceof AuthCallbackError) return error.message;
  if (!(error instanceof AuthError)) {
    return "Không kết nối được dịch vụ. Hãy kiểm tra mạng và thử lại.";
  }
  if (error.status === 429) {
    return "Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.";
  }
  switch (error.code) {
    case "email_not_confirmed":
      return "Email chưa được xác nhận. Hãy kiểm tra hộp thư.";
    case "otp_expired":
      return "Mã xác nhận không đúng hoặc đã hết hạn.";
    case "invalid_credentials":
      return "Email, số điện thoại hoặc mật khẩu không đúng.";
    case "weak_password":
      return "Mật khẩu chưa đáp ứng yêu cầu bảo mật.";
    case "same_password":
      return "Mật khẩu mới phải khác mật khẩu cũ.";
    default:
      return "Không thể xác thực. Hãy kiểm tra thông tin và thử lại.";
  }
}

/**
 * Vietnamese keyboards (Telex/VNI) turn letters into accented ones as you type: "anhson"
 * becomes "ánhon". Emails and phone numbers never contain them, so such input is stopped
 * with the reason instead of failing later as a wrong address or password.
 */
export const vietnameseImeMessage = "Có chữ tiếng Việt có dấu (do bộ gõ Telex/VNI). Hãy tắt gõ tiếng Việt rồi nhập lại.";

export function hasAccentedInput(value: string): boolean {
  return /[^\x20-\x7E]/.test(value.trim());
}

export function validateEmail(email: string): string | null {
  if (hasAccentedInput(email)) return vietnameseImeMessage;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? null
    : "Email chưa hợp lệ.";
}

/** Full API rule: 12+ characters with lowercase, uppercase, digit and symbol. */
export function validatePassword(password: string): string | null {
  const checks = passwordRuleChecks(password);
  if (!checks.length) return "Mật khẩu cần ít nhất 12 ký tự.";
  if (!checks.mixedCase || !checks.digit || !checks.symbol) {
    return "Mật khẩu cần chữ hoa, chữ thường, chữ số và ký tự đặc biệt.";
  }
  return null;
}
