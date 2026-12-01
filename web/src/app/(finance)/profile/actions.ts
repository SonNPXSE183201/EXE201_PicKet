"use server";

import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/core/auth/require-api-session";
import {
  detectProfileConflict,
  isConflictApiError,
  validateProfileFields,
  type ProfileFields,
  type ProfileSaveResult,
} from "./profile-conflict";

export async function saveProfileAction(input: {
  base: ProfileFields;
  draft: ProfileFields;
  forceOverwrite?: boolean;
}): Promise<ProfileSaveResult> {
  const validated = validateProfileFields(input.draft);
  if (!validated.ok) {
    return { status: "validation_error", errors: validated.errors };
  }

  const { accessToken, api } = await requireApiSession();

  if (!input.forceOverwrite) {
    try {
      const { profile: latest } = await api.currentProfile(accessToken);
      if (latest) {
        const serverProfile: ProfileFields = {
          displayName: latest.displayName,
          locale: latest.locale,
          timezone: latest.timezone,
        };
        const conflict = detectProfileConflict(
          input.base,
          serverProfile,
          validated.value,
        );
        if (conflict.conflicted) {
          return {
            status: "conflict",
            serverProfile,
            draft: validated.value,
            changedFields: conflict.changedFields,
          };
        }
      }
    } catch {
      // Proceed to PATCH if the pre-check cannot read; PATCH error handling covers failures.
    }
  }

  try {
    await api.updateProfile(accessToken, {
      display_name: validated.value.displayName,
      locale: validated.value.locale,
      timezone: validated.value.timezone,
    });
  } catch (error) {
    if (isConflictApiError(error)) {
      const latest = await api
        .currentProfile(accessToken)
        .then((response) => response.profile)
        .catch(() => null);
      const serverProfile: ProfileFields = latest
        ? {
            displayName: latest.displayName,
            locale: latest.locale,
            timezone: latest.timezone,
          }
        : input.base;
      const changed = detectProfileConflict(
        input.base,
        serverProfile,
        validated.value,
      ).changedFields;
      return {
        status: "conflict",
        serverProfile,
        draft: validated.value,
        changedFields: changed.length ? changed : ["displayName"],
      };
    }
    return {
      status: "error",
      message: "Không lưu được thay đổi. Kiểm tra kết nối rồi thử lại.",
    };
  }

  revalidatePath("/profile");
  revalidatePath("/dashboard");
  return { status: "saved", profile: validated.value };
}
