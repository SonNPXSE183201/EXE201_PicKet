import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../../supabase/migrations/20261130190000_unified_plan_sources.sql", import.meta.url), "utf8");
const users = readFileSync(new URL("../src/features/admin/views/users.tsx", import.meta.url), "utf8");

test("a Play plan lasts until Google's expiry, not 24 hours after the last in-app check", () => {
  assert.doesNotMatch(migration.replace(/^--.*$/gm, ""), /verified_at\s*>\s*now\(\)\s*-\s*interval/);
  for (const fn of ["public.current_plan", "picket_private.admin_user_filter", "public.billing_plan_summary", "public.payment_receive", "picket_private.admin_portal"]) {
    assert.match(migration, new RegExp(`create or replace function ${fn.replace(".", "\\.")}\\(`), fn);
  }
});

test("every channel feeds one list of live plans, hidden from API roles", () => {
  for (const source of ["google_play", "payos", "manual"]) assert.match(migration, new RegExp(`'${source}'`));
  assert.match(migration, /revoke all on picket_private\.active_plan_sources from public,anon,authenticated;/);
  assert.match(migration, /from picket_private\.active_plan_sources ps where ps\.user_id=u\.id[^)]*\) as plan/);
  assert.match(migration, /select tier into v_effective from picket_private\.active_plan_sources/);
});

test("the admin user list shows the plan from any channel and pages by 10", () => {
  assert.match(users, /\{ key: "plan", label: "Gói", render: \(u\) => planCell\(u\) \}/);
  assert.doesNotMatch(users, /label: "Gói Play"/);
  assert.match(users, /const PAGE_SIZE = 10;/);
  assert.match(migration, /u\.id limit 10 offset v_page\*10\) x;/);
  assert.match(users, /google_play: "Google Play", payos: "PayOS", manual: "Hỗ trợ"/);
});
