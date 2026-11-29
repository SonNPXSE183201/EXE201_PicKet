/**
 * Leaving the create-password step of an email sign-up ("Hủy đăng ký"): the account
 * Supabase created when the code was sent is not finished, so the API deletes it
 * (only while it is still pending), then the device signs out. A failed or
 * unreachable API never blocks signing out: the hourly server cleanup removes the
 * pending account later.
 */
export async function cancelPendingEmailSignup(deps: {
  accessToken: string | null;
  cancel: ((accessToken: string) => Promise<unknown>) | null;
  signOut: () => Promise<void>;
}): Promise<void> {
  if (deps.accessToken && deps.cancel) {
    try {
      await deps.cancel(deps.accessToken);
    } catch {
      // Covered by the scheduled cleanup of pending sign-ups.
    }
  }
  await deps.signOut();
}
