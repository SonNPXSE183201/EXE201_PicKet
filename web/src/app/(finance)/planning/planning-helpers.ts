import { MAX_MONEY, type BudgetMethod } from "@picket/domain";

export const BUDGET_METHOD_META: Record<
  BudgetMethod,
  { label: string; description: string }
> = {
  simple: {
    label: "Đơn giản",
    description: "Đặt hạn mức cố định hàng tháng cho từng danh mục chi tiêu.",
  },
  envelope: {
    label: "Phong bì",
    description: "Chia tiền vào từng túi riêng; chi hết túi nào thì điều chuyển từ túi khác.",
  },
  zero_based: {
    label: "Zero-based",
    description: "Phân bổ toàn bộ thu nhập dự kiến vào các túi đến khi phần chưa phân bổ bằng 0.",
  },
  fifty_thirty_twenty: {
    label: "50 / 30 / 20",
    description: "Cân đối 50% nhu cầu thiết yếu, 30% mong muốn và 20% tiết kiệm.",
  },
  event: {
    label: "Theo sự kiện",
    description: "Tập trung ngân sách theo từng dịp hoặc kế hoạch lớn trong tháng.",
  },
};

export function extractPlanningDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (normalized.length > 13) return normalized.slice(0, 13);
  if (Number(normalized) > MAX_MONEY) return String(MAX_MONEY);
  return normalized;
}

export function formatPlanningMoneyInput(digits: string): string {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function validateTransferLimitInput(input: {
  source: string;
  destination: string;
  amountDigits: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.source) {
    errors.source = "Vui lòng chọn túi nguồn.";
  }
  if (!input.destination) {
    errors.destination = "Vui lòng chọn túi đích.";
  } else if (input.source && input.source === input.destination) {
    errors.destination = "Túi đích phải khác túi nguồn.";
  }
  if (
    !input.amountDigits ||
    !/^\d+$/.test(input.amountDigits) ||
    Number(input.amountDigits) < 1
  ) {
    errors.amount = "Số tiền điều chuyển phải là số nguyên dương lớn hơn 0.";
  } else if (Number(input.amountDigits) > MAX_MONEY) {
    errors.amount = "Số tiền vượt quá giới hạn cho phép.";
  }
  return errors;
}

export function validateCloseMonthInput(input: {
  note: string;
  confirmation: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.note.trim().length > 1000) {
    errors.note = "Ghi chú tối đa 1.000 ký tự.";
  }
  if (input.confirmation.trim() !== "CLOSE") {
    errors.confirmation = 'Nhập chính xác "CLOSE" để xác nhận chốt tháng.';
  }
  return errors;
}
