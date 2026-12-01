"use server";

import { ApiError } from "@picket/api-client";
import type { CompleteOnboardingRequest } from "@picket/domain";
import { revalidatePath } from "next/cache";

import { requireApiSession } from "@/core/auth/require-api-session";

import { validateOnboardingRequest } from "./onboarding-validation";

export type CompleteOnboardingActionResult =
  | { ok: true }
  | { ok: false; message: string };

export async function completeOnboarding(
  request: CompleteOnboardingRequest,
): Promise<CompleteOnboardingActionResult> {
  // The session client's fetch invalidates this session's cached finance reads
  // (including GET /v1/me) after a write. A plain client would leave the cached
  // onboardingCompleted=false profile in place, so /dashboard would bounce the
  // user back to /onboarding until the cache expired.
  const { api, accessToken } = await requireApiSession();

  const validation = validateOnboardingRequest(request);
  if (!validation.ok) {
    return { ok: false, message: validation.message };
  }

  try {
    await api.completeOnboarding(accessToken, validation.value);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status >= 400 && error.status < 500) {
        return {
          ok: false,
          message: "Thông tin thiết lập chưa hợp lệ. Vui lòng kiểm tra lại.",
        };
      }
    }
    return {
      ok: false,
      message: "Chưa tạo được hồ sơ. Kiểm tra kết nối và thử lại.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/onboarding");
  return { ok: true };
}
