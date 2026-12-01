import { MAX_MONEY, type Budget } from "@picket/domain";
import type { KitTone } from "@/core/ui/kit";

export const BUDGET_TONES: readonly KitTone[] = ["peach", "blue", "lilac", "mint"];

export function extractBudgetMoneyDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (normalized.length > 13) return normalized.slice(0, 13);
  if (Number(normalized) > MAX_MONEY) return String(MAX_MONEY);
  return normalized;
}

export function formatBudgetMoneyInput(digits: string): string {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatBudgetCurrency(amount: number, currencyCode = "VND"): string {
  const code = currencyCode.trim().toUpperCase() || "VND";
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("vi-VN").format(amount)} ${code}`;
  }
}

export function budgetCurrencySymbol(currencyCode = "VND"): string {
  const code = currencyCode.trim().toUpperCase();
  return !code || code === "VND" ? "đ" : code;
}

export function pickBudgetTone(index: number): KitTone {
  return BUDGET_TONES[index % BUDGET_TONES.length];
}

export function pickBudgetIcon(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("ăn") || lower.includes("uống") || lower.includes("cafe")) return "receipt";
  if (lower.includes("xe") || lower.includes("di chuyển") || lower.includes("đi lại")) return "transfer";
  if (lower.includes("giải trí") || lower.includes("phim") || lower.includes("game")) return "heart";
  if (lower.includes("hóa đơn") || lower.includes("điện") || lower.includes("nước")) return "bolt";
  if (lower.includes("dự phòng") || lower.includes("tiết kiệm") || lower.includes("bảo hiểm")) return "shield";
  if (lower.includes("nhà") || lower.includes("thuê")) return "home";
  return "wallet";
}

export interface BudgetPocketItem {
  budget: Budget;
  categoryName: string;
  spent: number;
  limit: number;
  percent: number;
  status: "inactive" | "over" | "warning" | "ok";
  tone: KitTone;
  icon: string;
}

export function evaluateBudgetStatus(
  active: boolean,
  spent: number,
  limit: number,
  alertPercent: number,
): { percent: number; status: "inactive" | "over" | "warning" | "ok" } {
  const safeLimit = Math.max(1, limit);
  const percent = Math.round((Math.max(0, spent) / safeLimit) * 100);
  if (!active) return { percent, status: "inactive" };
  if (spent > limit) return { percent, status: "over" };
  if (percent >= alertPercent) return { percent, status: "warning" };
  return { percent, status: "ok" };
}

export function validateBudgetFormInput(input: {
  categoryId?: string;
  requireCategory?: boolean;
  name: string;
  limitDigits: string;
  alertPercent: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.requireCategory && !input.categoryId?.trim()) {
    errors.categoryId = "Vui lòng chọn danh mục chi tiêu.";
  }

  const name = input.name.trim();
  if (!name) {
    errors.name = "Vui lòng nhập tên túi ngân sách.";
  } else if (name.length > 120) {
    errors.name = "Tên ngân sách tối đa 120 ký tự.";
  }

  if (!input.limitDigits || !/^\d+$/.test(input.limitDigits) || Number(input.limitDigits) < 1) {
    errors.defaultLimit = "Hạn mức phải là số nguyên dương lớn hơn 0.";
  } else if (Number(input.limitDigits) > MAX_MONEY) {
    errors.defaultLimit = "Hạn mức vượt quá giới hạn cho phép.";
  }

  const alertVal = Number(input.alertPercent);
  if (!/^\d+$/.test(input.alertPercent.trim()) || !Number.isSafeInteger(alertVal) || alertVal < 1 || alertVal > 100) {
    errors.alertPercent = "Ngưỡng cảnh báo phải từ 1% đến 100%.";
  }

  return errors;
}
