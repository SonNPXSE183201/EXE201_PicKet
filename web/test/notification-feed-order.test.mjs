import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { buildReminders } from "../src/core/finance/reminders.ts";

function loadFeed({ partial = false } = {}) {
  const tables = {
    app_settings: { data: { notice: "System notice", maintenance: false }, error: null },
    partner_ads: {
      data: [
        { id: "old", title: "Old ad", body: "Partner", url: "https://example.com/old", created_at: "2026-11-20T10:00:00Z" },
        { id: "new", title: "New ad", body: "Partner", url: "https://example.com/new", created_at: "2026-11-24T19:00:00Z" },
        { id: "unsafe", title: "Unsafe", url: "http://example.com", created_at: "2026-11-30" },
      ],
      error: partial ? new Error("Ads unavailable") : null,
    },
  };
  const api = {
    listBills: async () => ({ bills: [
      { id: "old", title: "Old bill", status: "pending", dueAt: "2026-11-23" },
      { id: "new", title: "New bill", status: "pending", dueAt: "2026-11-26" },
    ] }),
    listSubscriptions: async () => ({ subscriptions: [] }),
    listKeepsakes: async () => ({ keepsakes: [] }),
    listBudgets: async () => ({ budgets: [] }),
    listAccounts: async () => ({ accounts: [] }),
    getPlanning: async () => ({ periods: [] }),
    announcements: async () => ({
      maintenance: { active: true, notice: "Maintenance notice" },
      items: [{ id: "news", revision: 2, title: "News", body: "Announcement", starts_at: "2026-11-24T12:00:00Z" }],
    }),
  };
  const dependencies = {
    "server-only": {},
    "@/core/auth/require-api-session": { requireApiSession: async () => ({ api, accessToken: "test", claims: { sub: "owner" } }) },
    "@/core/supabase/server": { createClient: async () => ({ from: (table) => {
      const query = {
        select: () => query, eq: () => query, order: () => query,
        maybeSingle: async () => tables[table], limit: async () => tables[table],
      };
      return query;
    } }) },
    "@/core/finance/load-window": {
      loadTransactionsInRange: async () => [],
      monthStart: (month) => `${month}-01T00:00:00+07:00`,
      monthEnd: (month) => `${month}-30T23:59:59.999+07:00`,
    },
    "@/core/finance/load-spending-splits": { loadSpendingSplits: async () => [] },
    "@/core/finance/overview": { vietnamDate: () => "2026-11-24" },
    "@/core/finance/reminders": { buildReminders },
    "@picket/domain": { safeAnnouncementTarget: () => ({ kind: "route", value: "/help" }) },
  };
  const source = readFileSync(new URL("../src/core/finance/load-notification-feed.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(compiled, { exports, URL, require: (id) => {
    assert.ok(id in dependencies, `Unexpected dependency: ${id}`);
    return dependencies[id];
  } });
  return exports.loadNotificationFeed();
}

test("final notification feed orders every source by date descending and preserves equal-date priority", async () => {
  const feed = await loadFeed();
  assert.deepEqual(Array.from(feed.rows, (row) => row.id), [
    "bill:new:2026-11-26",
    "partner:new",
    "announcement:news:2",
    "maintenance:Maintenance notice",
    "system:System notice",
    "bill:old:2026-11-23",
    "partner:old",
  ]);
  assert.equal(feed.owner, "owner");
  assert.equal(feed.hasPartialData, false);
  assert.equal(feed.rows.find((row) => row.id === "partner:new").external, true);
  assert.equal(feed.rows.find((row) => row.id === "announcement:news:2").href, "/help");
});

test("partial notification feeds retain descending order and the partial-data flag", async () => {
  const feed = await loadFeed({ partial: true });
  assert.equal(feed.hasPartialData, true);
  assert.equal(feed.rows[0].id, "bill:new:2026-11-26");
  assert.equal(feed.rows.at(-1).id, "partner:old");
});
