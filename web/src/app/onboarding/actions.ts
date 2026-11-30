"use server";

import type { CompleteOnboardingRequest } from "@picket/domain";
import { redirect } from "next/navigation";

import { requireApiSession } from "@/core/auth/require-api-session";

const allowedCurrencies = new Set(["VND", "USD"]);

export async function completeOnboarding(request: CompleteOnboardingRequest) {
  // The session client's fetch invalidates this session's cached finance reads
  // (including GET /v1/me) after a write. A plain client would leave the cached
  // onboardingCompleted=false profile in place, so /dashboard would bounce the
  // user back to /onboarding until the cache expired.
  const { api, accessToken } = await requireApiSession();
  const valid =
    request.displayName.trim().length > 0 &&
    request.displayName.trim().length <= 120 &&
    request.persona.trim().length > 0 &&
    request.persona.trim().length <= 80 &&
    request.goal.trim().length > 0 &&
    request.goal.trim().length <= 120 &&
    request.walletName.trim().length > 0 &&
    request.walletName.trim().length <= 80 &&
    allowedCurrencies.has(request.currencyCode) &&
    Number.isSafeInteger(request.openingBalance) &&
    Math.abs(request.openingBalance) <= 9_000_000_000_000;
  if (!valid) throw new Error("Thông tin onboarding chưa hợp lệ.");

  await api.completeOnboarding(accessToken, {
    ...request,
    displayName: request.displayName.trim(),
    walletName: request.walletName.trim(),
  });
  redirect("/dashboard");
}
