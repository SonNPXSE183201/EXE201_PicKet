import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelPendingEmailSignup, pendingSignupToken } from '../src/features/auth/email-signup-cancel.ts';
import { OTP_EXPIRED_MESSAGE, OTP_LIFETIME_SECONDS, otpExpired } from '../src/features/auth/otp-window.ts';

test('sign-up codes live 5 minutes; resend opens only after expiry', () => {
  assert.equal(OTP_LIFETIME_SECONDS, 300);
  assert.equal(otpExpired(OTP_LIFETIME_SECONDS), false);
  assert.equal(otpExpired(1), false);
  assert.equal(otpExpired(0), true);
  assert.equal(OTP_EXPIRED_MESSAGE, 'Mã đã hết hạn. Hãy gửi lại mã.');
});

test('only an unfinished email sign-up is cancelled', () => {
  assert.equal(pendingSignupToken({ access_token: 't', user: { user_metadata: { password_setup_required: true } } }), 't');
  assert.equal(pendingSignupToken({ access_token: 't', user: { user_metadata: { password_setup_required: false } } }), null);
  assert.equal(pendingSignupToken({ access_token: 't', user: { user_metadata: {} } }), null, 'API-required setup of an older account is only a sign-out');
  assert.equal(pendingSignupToken(null), null);
});

test('leaving cancels with the user token then signs out, even when the API fails', async () => {
  const calls = [];
  await cancelPendingEmailSignup({ pendingAccessToken: 't', cancel: async (token) => { calls.push(`cancel:${token}`); }, signOut: async () => { calls.push('signOut'); } });
  await cancelPendingEmailSignup({ pendingAccessToken: 't', cancel: async () => { calls.push('fail'); throw new Error('offline'); }, signOut: async () => { calls.push('signOut'); } });
  await cancelPendingEmailSignup({ pendingAccessToken: null, cancel: async () => { calls.push('never'); }, signOut: async () => { calls.push('signOut'); } });
  assert.deepEqual(calls, ['cancel:t', 'signOut', 'fail', 'signOut', 'signOut']);
});
