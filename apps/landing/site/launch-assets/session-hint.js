// The web app (app.picketfinance.com) sets a non-secret `picket_signed_in=1` cookie on
// .picketfinance.com while a session is active. It only changes the header link; the app
// still checks the real session, so a stale hint just lands on its sign-in page.
const appOrigin = 'https://app.picketfinance.com';
let signedIn = false;
try { signedIn = document.cookie.split(';').some((part) => part.trim() === 'picket_signed_in=1'); } catch { /* cookies blocked */ }
if (signedIn) {
  document.querySelectorAll('a[data-auth-link]').forEach((link) => {
    link.href = `${appOrigin}/session`;
    link.textContent = 'Dashboard';
  });
}
