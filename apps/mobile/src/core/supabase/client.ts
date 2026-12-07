import "react-native-url-polyfill/auto";

import { createClient, processLock, type SupabaseClient } from "@supabase/supabase-js";
import { fetch as expoFetch } from "expo/fetch";

import { readPublicConfig } from "@/core/config/public-config";
import { secureAuthStorage } from "@/core/storage/secure-auth-storage";
import { createAuthFetch } from "@/features/auth/auth-fetch";

const STORAGE_SIGN_TIMEOUT_MS = 10_000;

function createStorageSignFetch(fetcher: typeof fetch, storageSignUrl: string, timeoutMs: number): typeof fetch {
  const base = new URL(storageSignUrl);
  const signPath = base.pathname.replace(/\/$/, "") + "/";
  return async (input, init) => {
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input));
    if (url.origin !== base.origin || !url.pathname.startsWith(signPath)) return fetcher(input, init);
    const controller = new AbortController();
    const callerSignal = init?.signal ?? request?.signal;
    const onAbort = () => controller.abort();
    callerSignal?.addEventListener("abort", onAbort, { once: true });
    if (callerSignal?.aborted) controller.abort();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetcher(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onAbort);
    }
  };
}

const config = readPublicConfig();
// Same namespace as the SDK default; preserve existing installed sessions.
export const authStorageKey = config
  ? `sb-${new URL(config.supabaseUrl).hostname.split(".")[0]}-auth-token`
  : null;

const baseSupabaseUrl = config?.supabaseUrl.replace(/\/$/, "");

export const supabase: SupabaseClient | null = config
  ? createClient(config.supabaseUrl, config.supabasePublishableKey, {
      global: {
        fetch: createAuthFetch(
          createStorageSignFetch(globalThis.fetch.bind(globalThis), `${baseSupabaseUrl}/storage/v1/object/sign`, STORAGE_SIGN_TIMEOUT_MS),
          `${baseSupabaseUrl}/auth/v1`,
          10_000,
          expoFetch,
        ),
      },
      auth: {
        storageKey: authStorageKey!,
        storage: secureAuthStorage,
        // Shared with explicit offline logout cleanup. Keep covered against
        // the installed SDK: its legacy custom lock path is still supported.
        lock: processLock,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
