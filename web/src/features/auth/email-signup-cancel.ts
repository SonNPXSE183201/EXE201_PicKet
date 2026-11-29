/**
 * Leaving /create-password of an unfinished email sign-up: the account Supabase created
 * when the code was sent has no password yet, so the API deletes it (only while it is
 * still pending), then the browser signs out. A failed or unreachable API never blocks
 * signing out: the hourly server cleanup removes the pending account later.
 */
export async function cancelPendingEmailSignup(deps: {
  /** The signed-in user's token when the account is still flagged password_setup_required. */
  pendingAccessToken: string | null;
  cancel(accessToken: string): Promise<unknown>;
  signOut(): Promise<unknown>;
}): Promise<void> {
  if (deps.pendingAccessToken) {
    try {
      await deps.cancel(deps.pendingAccessToken);
    } catch {
      // Covered by the scheduled cleanup of pending sign-ups.
    }
  }
  await deps.signOut();
}

/** Access token of a session whose email sign-up is not finished (no password yet), else null. */
export function pendingSignupToken(session: { access_token?: string; user?: { user_metadata?: Record<string, unknown> | null } } | null | undefined): string | null {
  if (session?.user?.user_metadata?.password_setup_required !== true) return null;
  return typeof session.access_token === "string" && session.access_token ? session.access_token : null;
}
