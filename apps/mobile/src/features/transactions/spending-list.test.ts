import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import type { Transaction } from "@picket/domain";
import type { SpendingDay } from "./spending-list";

const source = readFileSync(new URL("./spending-list.tsx", import.meta.url), "utf8");
const code = source.slice(source.indexOf("export function dayKeyAt("), source.indexOf("export function signedAmount("));
const exports: { groupByDay?: (rows: Transaction[], timeZone: string, language: string) => SpendingDay[] } = {};
vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
  exports, Date, Intl, figmaCopy: () => "Sunday,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday",
});

test("spending days and their rows are newest first with descending IDs for equal instants", () => {
  const rows = [
    { id: "a", occurredAt: "2026-11-24T01:00:00Z" },
    { id: "previous", occurredAt: "2026-11-23T16:59:00Z" },
    { id: "b", occurredAt: "2026-11-24T08:00:00+07:00" },
    { id: "latest", occurredAt: "2026-11-24T02:00:00Z" },
    { id: "previous-new", occurredAt: "2026-11-23T16:59:30Z" },
  ] as Transaction[];
  const original = [...rows];
  const groups = exports.groupByDay!(rows, "Asia/Ho_Chi_Minh", "en");
  assert.deepEqual(Array.from(groups, (group) => group.key), ["2026-11-24", "2026-11-23"]);
  assert.deepEqual(Array.from(groups[0].rows, (row) => row.id), ["latest", "b", "a"]);
  assert.deepEqual(Array.from(groups[1].rows, (row) => row.id), ["previous-new", "previous"]);
  assert.deepEqual(rows, original);
  assert.equal(groups[0].rows[0], rows[3]);
});

test("grouping an empty spending list remains empty", () => {
  assert.equal(exports.groupByDay!([], "Asia/Ho_Chi_Minh", "en").length, 0);
});
