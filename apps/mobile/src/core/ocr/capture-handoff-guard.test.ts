import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("camera handoff rejects parallel submission and stale generation finalizers", () => {
  const source = readFileSync(new URL("../../app/capture/index.tsx", import.meta.url), "utf8");
  const handoff = source.slice(source.indexOf("async function continueToTransaction()"), source.indexOf("if (!hydrated) return"));
  assert.match(handoff, /if \(isContinuing \|\| isRecognizing\) return/);
  assert.match(handoff, /generation === imageGeneration.current\) setIsContinuing\(false\)/);
  const choose = source.slice(source.indexOf('async function choose('), source.indexOf('async function continueToTransaction()'));
  assert.match(choose, /if \(pickerBusy.current \|\| isContinuing \|\| isRecognizing\) return/);
});

test("a late server OCR result must not re-enable an attachment the user opted out of", () => {
  const source = readFileSync(new URL("../../app/capture/index.tsx", import.meta.url), "utf8");
  const completion = source.slice(source.indexOf("const outcome = await readReceiptWithAi"), source.indexOf("async function choose("));
  assert.match(completion, /if \(!current\(\)\) return/);
  assert.doesNotMatch(completion, /setAttachReceipt\(true\)/);
});
