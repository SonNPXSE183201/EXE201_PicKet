import { MAX_MONEY, type Transaction } from "@picket/domain";
import { validStatementDay } from "@/core/finance/reconciliation-policy";

export function extractReconcileDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (normalized.length > 13) return normalized.slice(0, 13);
  if (Number(normalized) > MAX_MONEY) return String(MAX_MONEY);
  return normalized;
}

export function formatReconcileMoneyInput(digits: string): string {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function reconcileCurrencySymbol(currencyCode?: string): string {
  const code = (currencyCode ?? "VND").trim().toUpperCase();
  return code === "VND" ? "đ" : code;
}

export function formatReconcileAmount(amount: number, currencyCode = "VND"): string {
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

export function formatShortDate(iso: string): string {
  const datePart = iso.slice(0, 10);
  const [year, month, day] = datePart.split("-");
  if (!year || !month || !day) return datePart;
  return `${day}/${month}/${year}`;
}

export const RECONCILE_KIND_LABEL: Record<Transaction["kind"], string> = {
  expense: "Chi tiêu",
  income: "Thu nhập",
  transfer: "Chuyển ví",
  refund: "Hoàn tiền",
};

export function validateReconcileInput(input: {
  accountId: string;
  statementDate: string;
  maxDate: string;
  statementBalanceDigits: string;
  difference: number | null;
  reason: string;
  confirmation: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!input.accountId) {
    errors.accountId = "Vui lòng chọn ví cần đối soát.";
  }
  if (!validStatementDay(input.statementDate, input.maxDate)) {
    errors.statementDate =
      "Ngày sao kê không hợp lệ hoặc vượt quá ngày hiện tại (UTC).";
  }
  if (!input.statementBalanceDigits || !/^\d+$/.test(input.statementBalanceDigits)) {
    errors.statementBalance = "Vui lòng nhập số dư trên sao kê (chỉ dùng chữ số không âm).";
  } else if (Number(input.statementBalanceDigits) > MAX_MONEY) {
    errors.statementBalance = "Số dư vượt quá giới hạn cho phép.";
  }

  const trimmedReason = input.reason.trim();
  if (input.difference !== 0 && !trimmedReason) {
    errors.reason = "Vui lòng nhập lý do điều chỉnh khi có chênh lệch số dư.";
  } else if (trimmedReason.length > 1000) {
    errors.reason = "Lý do tối đa 1.000 ký tự.";
  }

  if (input.confirmation.trim() !== "RECONCILE") {
    errors.confirmation = 'Nhập chính xác "RECONCILE" để xác nhận đối soát.';
  }

  return errors;
}
