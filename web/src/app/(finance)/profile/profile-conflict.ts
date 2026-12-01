import {
  normalizeOnboardingText,
  validateDisplayName,
} from "@/app/onboarding/onboarding-validation";

export interface ProfileFields {
  displayName: string;
  locale: string;
  timezone: string;
}

export type ProfileFieldKey = keyof ProfileFields;

export type ProfileSaveResult =
  | { status: "saved"; profile: ProfileFields }
  | { status: "validation_error"; errors: Partial<Record<ProfileFieldKey, string>> }
  | {
      status: "conflict";
      serverProfile: ProfileFields;
      draft: ProfileFields;
      changedFields: ProfileFieldKey[];
    }
  | { status: "error"; message: string };

const LOCALE_PATTERN = /^[a-z]{2}(?:-[A-Z]{2})?$/;

export function formatLocaleLabel(locale: string): string {
  if (locale === "vi-VN") return "Tiếng Việt (vi-VN)";
  if (locale === "en-US") return "English (en-US)";
  return locale;
}

export function validateProfileFields(
  input: ProfileFields,
):
  | { ok: true; value: ProfileFields }
  | { ok: false; errors: Partial<Record<ProfileFieldKey, string>> } {
  const errors: Partial<Record<ProfileFieldKey, string>> = {};
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.ok) {
    errors.displayName = nameCheck.message;
  }

  const locale = input.locale.trim();
  if (!LOCALE_PATTERN.test(locale)) {
    errors.locale = "Ngôn ngữ chưa hợp lệ.";
  }

  const timezone = input.timezone.trim();
  if (!timezone || timezone.length > 80) {
    errors.timezone = "Múi giờ chưa hợp lệ.";
  }

  if (Object.keys(errors).length > 0 || !nameCheck.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      displayName: nameCheck.value,
      locale,
      timezone,
    },
  };
}

function normalizedFields(fields: ProfileFields): ProfileFields {
  return {
    displayName: normalizeOnboardingText(fields.displayName),
    locale: fields.locale.trim(),
    timezone: fields.timezone.trim(),
  };
}

export function detectProfileConflict(
  base: ProfileFields,
  server: ProfileFields,
  draft: ProfileFields,
): { conflicted: boolean; changedFields: ProfileFieldKey[] } {
  const normBase = normalizedFields(base);
  const normServer = normalizedFields(server);
  const normDraft = normalizedFields(draft);

  const keys: ProfileFieldKey[] = ["displayName", "locale", "timezone"];
  const changedFields = keys.filter(
    (key) => normServer[key] !== normBase[key] && normServer[key] !== normDraft[key],
  );

  return {
    conflicted: changedFields.length > 0,
    changedFields,
  };
}

export function isConflictApiError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: unknown }).status;
  return status === 409 || status === 412;
}
