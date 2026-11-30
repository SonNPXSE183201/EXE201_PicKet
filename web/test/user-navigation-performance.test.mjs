import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { mapBounded } from "../src/core/finance/bounded-parallel.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("bounded parallel reads keep input order and cap concurrency", async () => {
  let inFlight = 0;
  let peak = 0;
  const items = Array.from({ length: 7 }, (_, i) => i);
  const results = await mapBounded(items, 4, async (item) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 7 - item));
    inFlight--;
    return item * 10;
  });
  assert.deepEqual(results, [0, 10, 20, 30, 40, 50, 60]);
  assert.equal(peak, 4);
  await assert.rejects(mapBounded(items, 3, async (item) => {
    if (item === 5) throw new Error("offline");
    return item;
  }), /offline/);
});

test("spending splits use the bounded parallel reader", () => {
  const source = read("src/core/finance/load-spending-splits.ts");
  assert.match(source, /mapBounded\(chunks, splitConcurrency/);
  assert.doesNotMatch(source, /for \(.*\)\s*splits\.push\(\s*\.\.\.\(await/);
});

test("realtime warm-up runs again after navigation and after each refresh", () => {
  const realtime = read("src/app/(finance)/finance-realtime.tsx");
  assert.match(realtime, /\}, \[router, targets, pathname, warmGeneration\]\);/);
  assert.match(realtime, /setWarmGeneration\(\(value\) => value \+ 1\)/);
});

test("forecast settings start in parallel with the page reads", () => {
  for (const page of ["src/app/(finance)/dashboard/page.tsx", "src/app/(finance)/forecast/page.tsx"]) {
    const source = read(page);
    const settings = source.indexOf("loadForecastSettings(api, accessToken)");
    assert.ok(settings > 0, page);
    assert.ok(settings < source.indexOf("await Promise.all"), page);
  }
});
