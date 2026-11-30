/**
 * The marketing site (picketfinance.com) is static and cannot read the app's Supabase
 * session (host-only, HttpOnly cookies on app.picketfinance.com). The proxy therefore mirrors
 * "signed in" into a tiny, non-secret cookie shared with the parent domain so the landing
 * header can show "Dashboard" instead of "Đăng nhập". It carries no identity or token: the
 * app still verifies the real session on every request.
 */
export const LANDING_HINT_COOKIE = "picket_signed_in";
export const LANDING_HINT_MAX_AGE = 60 * 60 * 24 * 7;

const SHARED_DOMAIN = "picketfinance.com";

/** Parent domain for the hint, or null on hosts outside picketfinance.com (localhost, previews). */
export function landingHintDomain(host: string | null | undefined): string | null {
  const name = (host ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  return name === SHARED_DOMAIN || name.endsWith(`.${SHARED_DOMAIN}`) ? `.${SHARED_DOMAIN}` : null;
}

type CookieWriter = { set(options: { name: string; value: string; domain: string; path: string; maxAge: number; sameSite: "lax"; secure: boolean; httpOnly: boolean }): unknown };

/**
 * Writes or clears the hint only when it differs from what the browser sent, so ordinary
 * navigations do not add a Set-Cookie header.
 */
export function syncLandingHint(current: string | undefined, signedIn: boolean, host: string | null | undefined, cookies: CookieWriter): void {
  const domain = landingHintDomain(host);
  if (!domain) return;
  if (signedIn === (current === "1")) return;
  cookies.set({
    name: LANDING_HINT_COOKIE,
    value: signedIn ? "1" : "",
    domain,
    path: "/",
    maxAge: signedIn ? LANDING_HINT_MAX_AGE : 0,
    sameSite: "lax",
    secure: true,
    httpOnly: false,
  });
}
