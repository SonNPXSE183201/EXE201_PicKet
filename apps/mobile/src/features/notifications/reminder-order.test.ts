import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import type { ReminderItem } from "./reminders";

const source = readFileSync(new URL("./reminders.ts", import.meta.url), "utf8");
const code = source.slice(source.indexOf("function reminderDate("), source.indexOf("export async function cancelUserReminders"));
const exports: { collectReminders?: (input: unknown, language: string, at: Date) => ReminderItem[] } = {};
vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports, Date, budgetWarnings: () => [{ id: "budget", name: "Budget" }], reminderLabel: () => "Reminder",
});

test("reminders sort by due instant descending across sources before Today and Earlier partitioning", () => {
  const now = new Date("2026-11-24T10:00:00Z");
  const input = {
    bills: [
      { id: "earlier-old", title: "Bill", status: "pending", dueAt: "2026-11-23T15:00:00Z" },
      { id: "today-old", title: "Bill", status: "pending", dueAt: "2026-11-24T11:00:00Z" },
      { id: "earlier-new", title: "Bill", status: "pending", dueAt: "2026-11-23T16:00:00Z" },
      { id: "today-new", title: "Bill", status: "pending", dueAt: "2026-11-24T20:00:00+07:00" },
    ],
    subscriptions: [{ id: "subscription", title: "Plan", active: true, nextDueAt: "2026-11-25", alertDays: 1 }],
    keepsakes: [{ id: "keepsake", title: "Keepsake", returnUntil: "2026-11-26" }],
    budgets: [], transactions: [],
  };
  const original = JSON.stringify(input);
  const reminders = exports.collectReminders!(input, "en", now);
  assert.deepEqual(Array.from(reminders, (item) => item.id.split(":")[1]), [
    "keepsake", "subscription", "today-new", "today-old", "budget", "earlier-new", "earlier-old",
  ]);
  assert.equal(JSON.stringify(input), original);

  // Exercise the actual screen partition with collected rows and a fixed clock.
  const screen = readFileSync(new URL("../../app/notifications.tsx", import.meta.url), "utf8");
  const partition = screen.slice(screen.indexOf("  const todayReminders:"), screen.indexOf("  // If items only exist in one partition"));
  const groups: { today?: ReminderItem[]; earlier?: ReminderItem[] } = {};
  vm.runInNewContext(ts.transpileModule(`${partition}\nexports.today = todayReminders; exports.earlier = earlierReminders;`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: groups, Date, now: now.getTime(), dueSoon: reminders });
  assert.deepEqual(Array.from(groups.today!, (item) => item.id.split(":")[1]), [
    "keepsake", "subscription", "today-new", "today-old", "budget",
  ]);
  assert.deepEqual(Array.from(groups.earlier!, (item) => item.id.split(":")[1]), ["earlier-new", "earlier-old"]);
});
