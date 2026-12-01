import { formatVnd, MAX_MONEY, type AccountKind, type FinancialAccount } from "@picket/domain";
import type { KitTone } from "@/core/ui/kit";

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "Tiền mặt",
  bank: "Ngân hàng",
  ewallet: "Ví điện tử",
  other: "Khác",
};

export const ACCOUNT_KIND_DESCRIPTIONS: Record<AccountKind, string> = {
  cash: "Ghi chép tiền mặt",
  bank: "Tài khoản ngân hàng",
  ewallet: "Thanh toán ví điện tử",
  other: "Tài khoản khác",
};

export const ACCOUNT_KIND_TONES: Record<AccountKind, KitTone> = {
  cash: "peach",
  bank: "blue",
  ewallet: "mint",
  other: "lilac",
};

export const ACCOUNT_KIND_ICONS: Record<AccountKind, string> = {
  cash: "wallet",
  bank: "wallet",
  ewallet: "qr",
  other: "grid",
};

export function formatCurrencyAmount(amount: number, currencyCode: string): string {
  const code = currencyCode.trim().toUpperCase() || "VND";
  if (code === "VND") return formatVnd(amount);
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: code,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("vi-VN").format(amount)} ${code}`;
  }
}

export function currencySymbol(currencyCode: string): string {
  const code = currencyCode.trim().toUpperCase();
  if (!code || code === "VND") return "đ";
  return code;
}

export function extractMoneyDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (normalized.length > 13) return normalized.slice(0, 13);
  if (Number(normalized) > MAX_MONEY) return String(MAX_MONEY);
  return normalized;
}

export function formatMoneyInputDisplay(digits: string): string {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export interface CurrencyTotal {
  currencyCode: string;
  total: number;
  count: number;
}

export function summarizeWalletTotals(
  accounts: readonly FinancialAccount[],
  balances: Record<string, number>,
): CurrencyTotal[] {
  const map = new Map<string, CurrencyTotal>();
  for (const account of accounts) {
    if (account.archived || account.deletedAt) continue;
    const code = account.currencyCode.toUpperCase();
    const current = map.get(code) ?? { currencyCode: code, total: 0, count: 0 };
    current.total += balances[account.id] ?? 0;
    current.count += 1;
    map.set(code, current);
  }
  return [...map.values()].sort((a, b) => {
    if (a.currencyCode === "VND") return -1;
    if (b.currencyCode === "VND") return 1;
    return b.count - a.count || a.currencyCode.localeCompare(b.currencyCode);
  });
}

export function validateAccountFormInput(input: {
  name: string;
  currencyCode: string;
  openingBalanceDigits?: string;
  requireOpeningBalance?: boolean;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên tài khoản.";
  } else if (name.length > 80) {
    errors.name = "Tên tài khoản tối đa 80 ký tự.";
  }

  const code = input.currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    errors.currencyCode = "Mã tiền tệ gồm đúng 3 chữ cái (ví dụ: VND, USD).";
  }

  if (input.requireOpeningBalance) {
    const raw = input.openingBalanceDigits ?? "";
    if (!raw || !/^\d+$/.test(raw)) {
      errors.openingBalance = "Vui lòng nhập số dư ban đầu (chỉ dùng chữ số không âm).";
    } else if (Number(raw) > MAX_MONEY) {
      errors.openingBalance = "Số dư ban đầu vượt quá giới hạn cho phép.";
    }
  }

  return errors;
}

export function accountTransactionsHref(accountId: string): string {
  const encoded = encodeURIComponent(accountId);
  return `/transactions?wallet=${encoded}&account=${encoded}`;
}

export function walletReconcileDiff(
  currentBalance: number,
  actualDigits: string,
): number | null {
  if (!actualDigits || !/^\d+$/.test(actualDigits)) return null;
  const parsed = Number(actualDigits);
  if (!Number.isSafeInteger(parsed) || parsed > MAX_MONEY) return null;
  return parsed - currentBalance;
}
