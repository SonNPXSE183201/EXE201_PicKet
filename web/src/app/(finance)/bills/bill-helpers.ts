import { MAX_MONEY, type Bill, type BillStatus } from "@picket/domain";

export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  pending: "Chờ thanh toán",
  paid: "Đã thanh toán",
  overdue: "Quá hạn",
  cancelled: "Đã hủy",
};

export const BILL_STATUS_OPTIONS: readonly BillStatus[] = [
  "pending",
  "paid",
  "overdue",
  "cancelled",
];

export function billStatusTone(
  status: BillStatus | string,
): "success" | "danger" | "warning" | "neutral" {
  if (status === "paid") return "success";
  if (status === "overdue") return "danger";
  if (status === "pending") return "warning";
  return "neutral";
}

export function billDateValue(iso: string): string {
  return iso.slice(0, 10);
}

export function formatBillDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return iso.slice(0, 10);
  return `${day}/${month}/${year}`;
}

export function billDueCountdown(
  bill: Pick<Bill, "dueAt" | "status">,
  todayYmd: string,
): string {
  if (bill.status === "paid") return "Đã hoàn tất thanh toán";
  if (bill.status === "cancelled") return "Hóa đơn đã hủy";
  const dueMs = Date.parse(`${bill.dueAt.slice(0, 10)}T00:00:00Z`);
  const todayMs = Date.parse(`${todayYmd.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) {
    return `Hạn ${formatBillDate(bill.dueAt)}`;
  }
  const days = Math.round((dueMs - todayMs) / 86_400_000);
  if (days < 0) return `Quá hạn ${Math.abs(days)} ngày`;
  if (days === 0) return "Đến hạn hôm nay";
  return `Còn ${days} ngày đến hạn`;
}

export function validateBillFormInput(input: {
  title: string;
  amountDigits: string;
  dueAt: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  if (!title) {
    errors.title = "Vui lòng nhập tên hóa đơn.";
  } else if (title.length > 160) {
    errors.title = "Tên hóa đơn tối đa 160 ký tự.";
  }

  if (
    !input.amountDigits ||
    !/^\d+$/.test(input.amountDigits) ||
    Number(input.amountDigits) < 1
  ) {
    errors.amount = "Số tiền phải là số nguyên dương lớn hơn 0.";
  } else if (Number(input.amountDigits) > MAX_MONEY) {
    errors.amount = "Số tiền vượt quá giới hạn cho phép.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueAt.trim())) {
    errors.dueAt = "Vui lòng chọn ngày đến hạn hợp lệ.";
  }

  return errors;
}
