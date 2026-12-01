import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { createFinanceFetch } from "../src/core/finance/finance-fetch.ts";

const actions = readFileSync(
  new URL("../src/app/onboarding/actions.ts", import.meta.url),
  "utf8",
);

const flow = readFileSync(
  new URL("../src/app/onboarding/onboarding-flow.tsx", import.meta.url),
  "utf8",
);

// Google sign-in lands on /dashboard first, which caches GET /v1/me
// (onboardingCompleted=false) under the session tag. Completing onboarding
// must drop that cache and return a structured result so the client can
// perform a clean full navigation to /dashboard without swallowing NEXT_REDIRECT.
test("completing onboarding writes through the session finance client and returns a result", () => {
  assert.doesNotMatch(actions, /new PicketApiClient\(/);
  assert.doesNotMatch(actions, /\bredirect\(/);
  assert.match(
    actions,
    /const \{[^}]*\bapi\b[^}]*\} = await requireApiSession\(\)/,
  );
  assert.match(actions, /validateOnboardingRequest\(/);
  assert.match(actions, /api\.completeOnboarding\(/);
  assert.match(actions, /revalidatePath\("\/dashboard"\)/);
  assert.ok(
    actions.indexOf("api.completeOnboarding(") <
      actions.indexOf('revalidatePath("/dashboard")'),
  );
  assert.ok(
    actions.indexOf('revalidatePath("/dashboard")') <
      actions.indexOf("return { ok: true }"),
  );
  assert.match(flow, /window\.location\.replace\("\/dashboard"\)/);
});

test("the onboarding POST invalidates the cached profile read", async () => {
  let invalidations = 0;
  const fetch = createFinanceFetch(
    "https://api.picket.test",
    "session-a",
    () => invalidations++,
    { fetch: async () => Response.json({ ok: true }) },
  );
  await fetch("https://api.picket.test/v1/onboarding", {
    method: "POST",
    headers: {
      authorization: "Bearer session-a",
      "content-type": "application/json",
    },
    body: "{}",
  });
  assert.equal(invalidations, 1);
});
