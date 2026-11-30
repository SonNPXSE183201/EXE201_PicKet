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

test("release Upload and Verified columns keep fixed widths, released only when rows stack", () => {
  const view = read("components/release-admin.tsx");
  assert.match(view, /key: "uploaded", label: "Tải lên", render:/);
  assert.match(view, /<span className="am-apk-verified">/);
  assert.doesNotMatch(view, /am-apk-uploaded">[^\n]*<small/);
  const css = read("components/modules.css");
  assert.match(css, /\.am-apk-uploaded \{[^}]*width: 220px;/);
  assert.match(css, /\.am-apk-uploaded > span \{[^}]*text-overflow: ellipsis; white-space: nowrap; \}/);
  assert.match(css, /\.am-apk-verified \{ display: block; width: 150px; \}/);
  assert.match(css, /\.is-stack \.am-apk-uploaded, \.am-history \.ap-table\.is-stack \.am-apk-verified \{ width: auto; \}/);
});
