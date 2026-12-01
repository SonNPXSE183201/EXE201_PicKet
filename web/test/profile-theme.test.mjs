import test from "node:test";
import assert from "node:assert/strict";
import {
  applyTheme,
  readThemePreference,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from "../src/app/(finance)/profile/theme-preference.ts";

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

test("theme choice is stored under picket-theme and applied to the document root", () => {
  const store = storage();
  const root = { dataset: {} };

  assert.equal(saveThemePreference("dark", store, root), true);
  assert.equal(store.values.get(THEME_STORAGE_KEY), "dark");
  assert.equal(root.dataset.theme, "dark");

  assert.equal(saveThemePreference("system", store, root), true);
  assert.equal(store.values.get(THEME_STORAGE_KEY), "system");
  assert.equal("theme" in root.dataset, false);
});

test("saved and invalid theme values resolve safely", () => {
  const root = { dataset: { theme: "light" } };
  assert.equal(readThemePreference(storage({ [THEME_STORAGE_KEY]: "dark" }), root), "dark");
  assert.equal(root.dataset.theme, "dark");

  assert.equal(readThemePreference(storage({ [THEME_STORAGE_KEY]: "sepia" }), root), "system");
  assert.equal("theme" in root.dataset, false);
});

test("theme still applies when browser storage is unavailable", () => {
  const root = { dataset: {} };
  const unavailable = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };

  assert.equal(saveThemePreference("light", unavailable, root), false);
  assert.equal(root.dataset.theme, "light");
  assert.equal(readThemePreference(unavailable, root), "system");
  assert.equal("theme" in root.dataset, false);
});

test("applyTheme removes the override for system mode", () => {
  const root = { dataset: { theme: "dark" } };
  applyTheme("system", root);
  assert.deepEqual(root.dataset, {});
});
