import { redirect } from "next/navigation";

import { requireApiSession } from "@/core/auth/require-api-session";

import { OnboardingFlow } from "./onboarding-flow";
import "./onboarding.css";

export default async function OnboardingPage() {
  const { api, accessToken } = await requireApiSession();
  const { profile } = await api.currentProfile(accessToken);
  if (profile?.onboardingCompleted) redirect("/dashboard");

  return <OnboardingFlow />;
}
