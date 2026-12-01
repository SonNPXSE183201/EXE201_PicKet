import type { WebReminder } from "@/core/finance/reminders";

export type ReminderCategory = "bill" | "subscription" | "budget" | "keepsake";

export interface ReminderSettings {
  enabled: boolean;
  timeOfDay: string;
  categories: Record<ReminderCategory, boolean>;
}

export const REMINDER_TIME_PRESETS = ["08:00", "09:00", "12:00", "20:00"] as const;

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  timeOfDay: "09:00",
  categories: {
    bill: true,
    subscription: true,
    budget: true,
    keepsake: true,
  },
};

const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeOfDay(value: unknown): value is string {
  return typeof value === "string" && TIME_OF_DAY_PATTERN.test(value);
}

export function normalizeReminderSettings(raw: unknown): ReminderSettings {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_REMINDER_SETTINGS,
      categories: { ...DEFAULT_REMINDER_SETTINGS.categories },
    };
  }
  const source = raw as Record<string, unknown>;
  const rawCategories =
    source.categories && typeof source.categories === "object"
      ? (source.categories as Record<string, unknown>)
      : {};

  return {
    enabled:
      typeof source.enabled === "boolean"
        ? source.enabled
        : DEFAULT_REMINDER_SETTINGS.enabled,
    timeOfDay: isValidTimeOfDay(source.timeOfDay)
      ? source.timeOfDay
      : DEFAULT_REMINDER_SETTINGS.timeOfDay,
    categories: {
      bill:
        typeof rawCategories.bill === "boolean"
          ? rawCategories.bill
          : DEFAULT_REMINDER_SETTINGS.categories.bill,
      subscription:
        typeof rawCategories.subscription === "boolean"
          ? rawCategories.subscription
          : DEFAULT_REMINDER_SETTINGS.categories.subscription,
      budget:
        typeof rawCategories.budget === "boolean"
          ? rawCategories.budget
          : DEFAULT_REMINDER_SETTINGS.categories.budget,
      keepsake:
        typeof rawCategories.keepsake === "boolean"
          ? rawCategories.keepsake
          : DEFAULT_REMINDER_SETTINGS.categories.keepsake,
    },
  };
}

export function reminderCategoryFor(kind: string): ReminderCategory | null {
  if (kind === "bill") return "bill";
  if (kind === "subscription") return "subscription";
  if (kind === "budget") return "budget";
  if (kind === "warranty" || kind === "return") return "keepsake";
  return null;
}

export function isAnnouncementRow(
  row: Pick<WebReminder, "id" | "kind">,
): boolean {
  return (
    row.kind === "system" ||
    row.id.startsWith("announcement:") ||
    row.id.startsWith("maintenance:") ||
    row.id.startsWith("system:")
  );
}

export function partitionNotificationRows(
  rows: WebReminder[],
  settings: ReminderSettings,
): {
  announcements: WebReminder[];
  reminders: WebReminder[];
  hiddenCount: number;
} {
  const announcements: WebReminder[] = [];
  const reminders: WebReminder[] = [];
  let hiddenCount = 0;

  for (const row of rows) {
    if (isAnnouncementRow(row)) {
      announcements.push(row);
      continue;
    }
    const category = reminderCategoryFor(row.kind);
    if (category) {
      if (!settings.enabled || !settings.categories[category]) {
        hiddenCount += 1;
        continue;
      }
    }
    reminders.push(row);
  }

  return { announcements, reminders, hiddenCount };
}

export function parseStoredIdList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}
