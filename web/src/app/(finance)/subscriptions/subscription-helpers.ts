import {
  MAX_MONEY,
  type FinanceSubscription,
  type SubscriptionCadence,
} from "@picket/domain";
import type { KitTone } from "@/core/ui/kit";

export const CADENCE_LABELS: Record<SubscriptionCadence, string> = {
  weekly: "Hàng tuần",
  monthly: "Hàng tháng",
  quarterly: "Hàng quý",
  yearly: "Hàng năm",
  custom: "Tùy chỉnh",
};

export const SUBSCRIPTION_TONES: readonly KitTone[] = [
  "lilac",
  "blue",
  "peach",
  "mint",
];

export function extractSubscriptionDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (normalized.length > 13) return normalized.slice(0, 13);
  if (Number(normalized) > MAX_MONEY) return String(MAX_MONEY);
  return normalized;
}

export function formatSubscriptionMoneyInput(digits: string): string {
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function dateValue(iso: string): string {
  return iso.slice(0, 10);
}

export function formatVietnamShortDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return iso.slice(0, 10);
  return `${day}/${month}/${year}`;
}

export function daysUntilDue(nextDueAt: string, todayYmd: string): number {
  const dueMs = Date.parse(`${nextDueAt.slice(0, 10)}T00:00:00Z`);
  const todayMs = Date.parse(`${todayYmd.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 0;
  return Math.round((dueMs - todayMs) / 86_400_000);
}

export function dueStatusInfo(
  item: FinanceSubscription,
  todayYmd: string,
): { label: string; status: "success" | "warning" | "danger" | "neutral"; days: number } {
  const days = daysUntilDue(item.nextDueAt, todayYmd);
  if (!item.active) {
    return { label: "Tạm dừng", status: "neutral", days };
  }
  if (days < 0) {
    return { label: `Quá hạn ${Math.abs(days)} ngày`, status: "danger", days };
  }
  if (days === 0) {
    return { label: "Đến hạn hôm nay", status: "warning", days };
  }
  if (days <= Math.max(7, item.alertDays)) {
    return { label: `Còn ${days} ngày`, status: "warning", days };
  }
  return { label: `Còn ${days} ngày`, status: "success", days };
}

export function summarizeSubscriptions(
  subscriptions: readonly FinanceSubscription[],
  todayYmd: string,
) {
  const active = subscriptions.filter((s) => !s.deletedAt && s.active);
  let next30Amount = 0;
  let next30Count = 0;
  let next7Amount = 0;
  let next7Count = 0;

  for (const item of active) {
    const days = daysUntilDue(item.nextDueAt, todayYmd);
    if (days >= 0 && days <= 30) {
      next30Amount += item.amount;
      next30Count += 1;
    }
    if (days <= 7) {
      next7Amount += item.amount;
      next7Count += 1;
    }
  }

  return {
    activeCount: active.length,
    next30Amount,
    next30Count,
    next7Amount,
    next7Count,
  };
}

export function pickSubscriptionIcon(title: string): string {
  const lower = title.toLowerCase();
  if (lower.includes("nhà") || lower.includes("thuê") || lower.includes("phòng")) return "home";
  if (lower.includes("điện") || lower.includes("internet") || lower.includes("wifi") || lower.includes("fpt")) return "bolt";
  if (lower.includes("nhạc") || lower.includes("spotify") || lower.includes("netflix") || lower.includes("youtube")) return "sparkle";
  return "receipt";
}

export function validateSubscriptionFormInput(input: {
  title: string;
  amountDigits: string;
  cycleMonths: string;
  nextDueAt: string;
  alertDays: string;
  note: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  if (!title) {
    errors.title = "Vui lòng nhập tên khoản định kỳ.";
  } else if (title.length > 160) {
    errors.title = "Tên khoản định kỳ tối đa 160 ký tự.";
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

  const cycle = Number(input.cycleMonths);
  if (
    !/^\d+$/.test(input.cycleMonths.trim()) ||
    !Number.isSafeInteger(cycle) ||
    cycle < 1 ||
    cycle > 120
  ) {
    errors.cycleMonths = "Số tháng/chu kỳ phải từ 1 đến 120.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.nextDueAt.trim())) {
    errors.nextDueAt = "Vui lòng chọn ngày đến hạn tiếp theo.";
  }

  const alert = Number(input.alertDays);
  if (
    !/^\d+$/.test(input.alertDays.trim()) ||
    !Number.isSafeInteger(alert) ||
    alert < 0 ||
    alert > 365
  ) {
    errors.alertDays = "Số ngày nhắc trước phải từ 0 đến 365.";
  }

  if (input.note.trim().length > 2000) {
    errors.note = "Ghi chú tối đa 2.000 ký tự.";
  }

  return errors;
}

export function upcomingDueDates(
  nextDueAt: string,
  cadence: SubscriptionCadence,
  cycleMonths: number,
  count = 3,
): string[] {
  const baseYmd = nextDueAt.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseYmd) || count < 1) return [];
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (i > 0) {
      if (cadence === "weekly") {
        dt.setUTCDate(dt.getUTCDate() + 7 * i);
      } else {
        const stepMonths =
          cadence === "yearly"
            ? 12
            : cadence === "quarterly"
              ? 3
              : cadence === "monthly"
                ? 1
                : Math.max(1, cycleMonths);
        dt.setUTCMonth(dt.getUTCMonth() + stepMonths * i);
      }
    }
    dates.push(dt.toISOString().slice(0, 10));
  }
  return dates;
}
