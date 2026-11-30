import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../src/features/admin/${path}`, import.meta.url), "utf8");

test("lists the page slices itself show 10 rows at a time", () => {
  assert.match(read("views/growth.tsx"), /const PAGE_SIZE = 10;/);
  assert.match(read("views/content.tsx"), /const LESSON_PAGE_SIZE = 10;/);
  assert.match(read("components/release-admin.tsx"), /const PAGE_SIZE = 10;/);
  assert.match(read("components/announcement-admin.tsx"), /const PAGE_SIZE = 10;/);
  const ops = read("views/operations.tsx");
  assert.match(ops, /const LIST_PAGE_SIZE = 10;/);
  // Server-paged sections keep the page size of picket_private.admin_portal.
  assert.match(ops, /export const PAGE_SIZE = 25;/);
});

test("backend diagnostics (up to 300 rows) are paged on the health and OCR screens", () => {
  assert.match(read("views/operations.tsx"), /rows=\{visibleDiagnostics\}[\s\S]*pageParam="diagPage"/);
  assert.match(read("views/growth.tsx"), /rows=\{visibleDiagnostics\}[\s\S]*pageParam="diagPage"/);
});

test("the release upload column keeps time and uploader on one line, wrapping only when stacked", () => {
  assert.match(read("components/release-admin.tsx"), /key: "uploaded", label: "Tải lên", render:/);
  const css = read("components/modules.css");
  assert.match(css, /\.am-apk-uploaded \{[^}]*justify-items: start; text-align: left; \}/);
  assert.match(css, /\.am-apk-uploaded > span \{ display: block; white-space: nowrap; \}/);
  assert.match(css, /\.ap-table\.is-stack \.am-apk-uploaded > span \{ white-space: normal; overflow-wrap: anywhere; \}/);
  assert.doesNotMatch(read("components/release-admin.tsx"), /am-apk-uploaded">[^\n]*<small/);
});
