export const ONBOARDING_PERSONAS = [
  "Đi làm",
  "Sinh viên",
  "Tự do",
  "Gia đình",
] as const;

export const ONBOARDING_GOALS = [
  "Hiểu chi tiêu",
  "Tiết kiệm",
  "Quản lý hóa đơn",
] as const;

export const ONBOARDING_CURRENCIES = ["VND", "USD"] as const;

export type OnboardingPersona = (typeof ONBOARDING_PERSONAS)[number];
export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number];
export type OnboardingCurrency = (typeof ONBOARDING_CURRENCIES)[number];

export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 40;
export const MAX_OPENING_BALANCE = 9_000_000_000_000;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

export type OnboardingField =
  | "displayName"
  | "persona"
  | "goal"
  | "currencyCode"
  | "walletName"
  | "openingBalance";

export interface OnboardingRequestInput {
  displayName: string;
  persona: string;
  goal: string;
  currencyCode: string;
  walletName: string;
  openingBalance: number | string;
}

export interface ValidatedOnboardingRequest {
  displayName: string;
  persona: OnboardingPersona;
  goal: OnboardingGoal;
  currencyCode: OnboardingCurrency;
  walletName: string;
  openingBalance: number;
}

const allowedPersonas = new Set<string>(ONBOARDING_PERSONAS);
const allowedGoals = new Set<string>(ONBOARDING_GOALS);
const allowedCurrencies = new Set<string>(ONBOARDING_CURRENCIES);

const displayNameAllowedPattern = /^[\p{L}\p{M} .'-]+$/u;
const containsLetterPattern = /\p{L}/u;
const walletNameAllowedPattern = /^[\p{L}\p{M}0-9 .'&_-]+$/u;
const containsLetterOrDigitPattern = /[\p{L}0-9]/u;
const nonNegativeIntegerPattern = /^[0-9]+$/;

export function normalizeOnboardingText(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").normalize("NFC");
}

export function validateDisplayName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, message: "Hãy nhập tên hiển thị." };
  }
  const value = normalizeOnboardingText(raw);
  if (value.length === 0) {
    return { ok: false, message: "Hãy nhập tên hiển thị." };
  }
  const length = Array.from(value).length;
  if (length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) {
    return {
      ok: false,
      message: `Tên hiển thị cần từ ${NAME_MIN_LENGTH} đến ${NAME_MAX_LENGTH} ký tự.`,
    };
  }
  if (!displayNameAllowedPattern.test(value)) {
    return {
      ok: false,
      message: "Tên hiển thị chỉ gồm chữ cái, khoảng trắng và ký tự . ' -",
    };
  }
  if (!containsLetterPattern.test(value)) {
    return {
      ok: false,
      message: "Tên hiển thị cần chứa ít nhất một chữ cái.",
    };
  }
  return { ok: true, value };
}

export function validateWalletName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, message: "Hãy nhập tên ví." };
  }
  const value = normalizeOnboardingText(raw);
  if (value.length === 0) {
    return { ok: false, message: "Hãy nhập tên ví." };
  }
  const length = Array.from(value).length;
  if (length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) {
    return {
      ok: false,
      message: `Tên ví cần từ ${NAME_MIN_LENGTH} đến ${NAME_MAX_LENGTH} ký tự.`,
    };
  }
  if (!walletNameAllowedPattern.test(value)) {
    return {
      ok: false,
      message: "Tên ví chỉ gồm chữ cái, chữ số, khoảng trắng và ký tự . ' - _ &",
    };
  }
  if (!containsLetterOrDigitPattern.test(value)) {
    return {
      ok: false,
      message: "Tên ví cần chứa ít nhất một chữ cái hoặc chữ số.",
    };
  }
  return { ok: true, value };
}

export function sanitizeBalanceDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length === 0) return "";
  return digits.replace(/^0+(?=[0-9])/, "");
}

export function formatBalanceDigits(rawDigits: string): string {
  const digits = sanitizeBalanceDigits(rawDigits);
  if (digits.length === 0) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function caretIndexForDigits(
  formatted: string,
  digitCount: number,
): number {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < formatted.length; index += 1) {
    const ch = formatted[index];
    if (ch >= "0" && ch <= "9") {
      seen += 1;
      if (seen === digitCount) return index + 1;
    }
  }
  return formatted.length;
}

export function validateOpeningBalance(
  input: unknown,
): ValidationResult<number> {
  if (typeof input === "number") {
    if (!Number.isSafeInteger(input)) {
      return {
        ok: false,
        message: "Số dư chỉ gồm chữ số nguyên không âm.",
      };
    }
    if (input < 0) {
      return {
        ok: false,
        message: "Số dư không được là số âm.",
      };
    }
    if (input > MAX_OPENING_BALANCE) {
      return {
        ok: false,
        message: "Số dư tối đa là 9.000.000.000.000.",
      };
    }
    return { ok: true, value: input };
  }

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.length === 0) {
      return {
        ok: false,
        message: "Hãy nhập số dư hiện tại (hoặc chọn 0).",
      };
    }
    if (trimmed.startsWith("-")) {
      return {
        ok: false,
        message: "Số dư không được là số âm.",
      };
    }
    if (!nonNegativeIntegerPattern.test(trimmed)) {
      return {
        ok: false,
        message: "Số dư chỉ gồm chữ số nguyên không âm.",
      };
    }
    if (BigInt(trimmed) > BigInt(MAX_OPENING_BALANCE)) {
      return {
        ok: false,
        message: "Số dư tối đa là 9.000.000.000.000.",
      };
    }
    return { ok: true, value: Number(trimmed) };
  }

  return { ok: false, message: "Số dư chưa hợp lệ." };
}

export function currencySymbolFor(currencyCode: string): string {
  return currencyCode === "USD" ? "$" : "₫";
}

export function validateOnboardingRequest(
  input: OnboardingRequestInput,
):
  | { ok: true; value: ValidatedOnboardingRequest }
  | { ok: false; message: string; field: OnboardingField } {
  const displayName = validateDisplayName(input.displayName);
  if (!displayName.ok) {
    return { ok: false, message: displayName.message, field: "displayName" };
  }

  const persona =
    typeof input.persona === "string"
      ? normalizeOnboardingText(input.persona)
      : "";
  if (!allowedPersonas.has(persona)) {
    return {
      ok: false,
      message: "Vui lòng chọn nhịp sống phù hợp.",
      field: "persona",
    };
  }

  const goal =
    typeof input.goal === "string" ? normalizeOnboardingText(input.goal) : "";
  if (!allowedGoals.has(goal)) {
    return {
      ok: false,
      message: "Vui lòng chọn mục tiêu chính phù hợp.",
      field: "goal",
    };
  }

  const currencyCode =
    typeof input.currencyCode === "string"
      ? input.currencyCode.trim().toUpperCase()
      : "";
  if (!allowedCurrencies.has(currencyCode)) {
    return {
      ok: false,
      message: "Đơn vị tiền tệ chưa được hỗ trợ.",
      field: "currencyCode",
    };
  }

  const walletName = validateWalletName(input.walletName);
  if (!walletName.ok) {
    return { ok: false, message: walletName.message, field: "walletName" };
  }

  const openingBalance = validateOpeningBalance(input.openingBalance);
  if (!openingBalance.ok) {
    return {
      ok: false,
      message: openingBalance.message,
      field: "openingBalance",
    };
  }

  return {
    ok: true,
    value: {
      displayName: displayName.value,
      persona: persona as OnboardingPersona,
      goal: goal as OnboardingGoal,
      currencyCode: currencyCode as OnboardingCurrency,
      walletName: walletName.value,
      openingBalance: openingBalance.value,
    },
  };
}
