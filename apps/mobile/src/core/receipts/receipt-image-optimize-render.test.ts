import assert from "node:assert/strict";
import test from "node:test";
import { optimizeReceiptImageWithContext } from "./receipt-image-optimize-render";

test("resizes oversized images to max 1600px, saves JPEG, copies output, and releases both ImageRefs and context", async () => {
  const released: string[] = [];
  const resizedTo: { width: number; height: number }[] = [];
  const copied: string[] = [];
  const discarded: string[] = [];
  let renderCount = 0;

  await optimizeReceiptImageWithContext(
    {
      render: async () => {
        renderCount += 1;
        if (renderCount === 1) {
          return { width: 3000, height: 4000, release: () => released.push("original") };
        }
        return { width: 1200, height: 1600, release: () => released.push("resized") };
      },
      resize: (size) => { resizedTo.push(size); },
      release: () => { released.push("context"); },
    },
    async (image) => {
      assert.equal(image.width, 1200);
      assert.equal(image.height, 1600);
      return { uri: "file:///tmp/manipulated-1.jpg" };
    },
    async (uri) => { copied.push(uri); },
    (uri) => { discarded.push(uri); },
  );

  assert.deepEqual(resizedTo, [{ width: 1200, height: 1600 }]);
  assert.deepEqual(copied, ["file:///tmp/manipulated-1.jpg"]);
  assert.deepEqual(discarded, ["file:///tmp/manipulated-1.jpg"]);
  assert.deepEqual(released, ["resized", "original", "context"]);
});

test("re-encodes images already within 1600px (such as large PNG screenshots) without resizing and releases ImageRef", async () => {
  const released: string[] = [];
  let resizeCalled = false;
  let savedWidth = 0;

  await optimizeReceiptImageWithContext(
    {
      render: async () => ({ width: 1080, height: 1500, release: () => released.push("original") }),
      resize: () => { resizeCalled = true; },
      release: () => { released.push("context"); },
    },
    async (image) => {
      savedWidth = image.width;
      return { uri: "file:///tmp/reencoded.jpg" };
    },
    async () => undefined,
    () => undefined,
  );

  assert.equal(resizeCalled, false);
  assert.equal(savedWidth, 1080);
  assert.deepEqual(released, ["original", "context"]);
});

test("always releases ImageRefs and discards temp output even when copy or save fails", async () => {
  const released: string[] = [];
  const discarded: string[] = [];
  let renderCount = 0;

  await assert.rejects(
    optimizeReceiptImageWithContext(
      {
        render: async () => {
          renderCount += 1;
          return renderCount === 1
            ? { width: 2400, height: 3200, release: () => { released.push("original"); throw new Error("ignore"); } }
            : { width: 1200, height: 1600, release: () => released.push("resized") };
        },
        resize: () => undefined,
        release: () => { released.push("context"); },
      },
      async () => ({ uri: "file:///tmp/fail.jpg" }),
      async () => { throw new Error("copy failed"); },
      (uri) => { discarded.push(uri); },
    ),
    /copy failed/,
  );

  assert.deepEqual(released, ["resized", "original", "context"]);
  assert.deepEqual(discarded, ["file:///tmp/fail.jpg"]);
});
