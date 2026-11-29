import assert from "node:assert/strict";
import test from "node:test";

import { cancelPendingEmailSignup } from "./email-signup-cancel";

test("leaving an unfinished email sign-up deletes it with the user's token, then signs out", async () => {
  const calls: string[] = [];
  await cancelPendingEmailSignup({
    accessToken: "token-1",
    cancel: async (token) => { calls.push(`cancel:${token}`); },
    signOut: async () => { calls.push("signOut"); },
  });
  assert.deepEqual(calls, ["cancel:token-1", "signOut"]);
});

test("a failed cancel still signs out (the server cleanup removes the account later)", async () => {
  const calls: string[] = [];
  await cancelPendingEmailSignup({
    accessToken: "token-1",
    cancel: async () => { calls.push("cancel"); throw Object.assign(new Error("offline"), { status: 0 }); },
    signOut: async () => { calls.push("signOut"); },
  });
  assert.deepEqual(calls, ["cancel", "signOut"]);
});

test("without a session token or API only the sign-out runs", async () => {
  const calls: string[] = [];
  await cancelPendingEmailSignup({ accessToken: null, cancel: async () => { calls.push("cancel"); }, signOut: async () => { calls.push("signOut"); } });
  await cancelPendingEmailSignup({ accessToken: "t", cancel: null, signOut: async () => { calls.push("signOut"); } });
  assert.deepEqual(calls, ["signOut", "signOut"]);
});

test("a sign-out failure is reported to the screen", async () => {
  await assert.rejects(
    cancelPendingEmailSignup({ accessToken: "t", cancel: async () => undefined, signOut: () => Promise.reject(new Error("storage")) }),
    /storage/,
  );
});
