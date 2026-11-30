"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { syncLandingHint } from "@/core/auth/landing-session-hint";

import { createClient } from "@/core/supabase/server";
import {revokePinDevice} from '@/features/auth/pin-actions';

export async function signOut() {
  try { await revokePinDevice(); } catch { /* Auth sign-out below revokes the underlying refresh session. */ }
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  const requestHeaders = await headers();
  // Clear the landing "Dashboard" hint right away (the proxy would only notice on the next request).
  syncLandingHint("1", false, requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"), await cookies());
  redirect("/login");
}
