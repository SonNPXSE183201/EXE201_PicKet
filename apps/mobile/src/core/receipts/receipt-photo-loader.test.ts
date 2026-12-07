import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createOwnerCacheLifecycle } from "../sync/owner-cache-lifecycle";
import {
  createReceiptPhotoLoader,
  RECEIPT_DOWNLOAD_TIMEOUT_MS,
  RECEIPT_SIGNED_URL_TIMEOUT_MS,
  type ReceiptPhotoLoaderDeps,
} from "./receipt-photo-loader";

function createTestHarness(overrides: Partial<ReceiptPhotoLoaderDeps> = {}) {
  const lifecycle = createOwnerCacheLifecycle({
    isRetired: async () => false,
    retire: async () => undefined,
    resume: async () => undefined,
  });
  const cachedFiles = new Set<string>();
  const tempFiles = new Set<string>();
  let signCalls = 0;
  let downloadCalls = 0;
  let moveCalls = 0;
  let deleteCalls = 0;
  let tempSeq = 0;

  const deps: ReceiptPhotoLoaderDeps = {
    photoFile: (path) => `file:///cache/receipt-photos/${path.replace(/[^\w.-]+/g, "_")}`,
    fileExists: async (uri) => cachedFiles.has(uri),
    createSignedUrl: async (path) => {
      signCalls += 1;
      return `https://storage.test/sign/${path}?n=${signCalls}`;
    },
    downloadToTemp: async (_url, tempUri) => {
      downloadCalls += 1;
      tempFiles.add(tempUri);
      return { status: 200 };
    },
    moveIntoCache: async (owner, tempUri, targetUri) => {
      await lifecycle.run(owner, async () => {
        moveCalls += 1;
        tempFiles.delete(tempUri);
        cachedFiles.add(targetUri);
      });
    },
    deleteCachedFile: async (owner, targetUri) => {
      await lifecycle.run(owner, async () => {
        deleteCalls += 1;
        cachedFiles.delete(targetUri);
      });
    },
    deleteTempFile: async (tempUri) => {
      tempFiles.delete(tempUri);
    },
    tempPath: (targetUri) => `${targetUri}.${++tempSeq}.part`,
    ...overrides,
  };

  return {
    lifecycle,
    cachedFiles,
    tempFiles,
    loader: createReceiptPhotoLoader(deps),
    counts: () => ({ signCalls, downloadCalls, moveCalls, deleteCalls }),
  };
}

test("default timeouts match 10s signed URL and 20s download budgets", () => {
  assert.equal(RECEIPT_SIGNED_URL_TIMEOUT_MS, 10_000);
  assert.equal(RECEIPT_DOWNLOAD_TIMEOUT_MS, 20_000);
});

test("per-path local file cache returns immediately without signing or downloading", async () => {
  const h = createTestHarness();
  const path = "owner-1/receipts/r1.jpg";
  h.cachedFiles.add("file:///cache/receipt-photos/owner-1_receipts_r1.jpg");

  const result = await h.loader.load("owner-1", path, new AbortController().signal);
  assert.equal(result, "file:///cache/receipt-photos/owner-1_receipts_r1.jpg");
  assert.deepEqual(h.counts(), { signCalls: 0, downloadCalls: 0, moveCalls: 0, deleteCalls: 0 });
});

test("downloads once to the receipt photo file and returns the local file URI without double downloading", async () => {
  const h = createTestHarness();
  const path = "owner-1/receipts/r2.jpg";

  const [first, second] = await Promise.all([
    h.loader.load("owner-1", path, new AbortController().signal),
    h.loader.load("owner-1", path, new AbortController().signal),
  ]);
  assert.equal(first, "file:///cache/receipt-photos/owner-1_receipts_r2.jpg");
  assert.equal(second, first);
  assert.deepEqual(h.counts(), { signCalls: 1, downloadCalls: 1, moveCalls: 1, deleteCalls: 0 });
  assert.equal(h.tempFiles.size, 0);
});

test("network download never holds the owner FIFO lock; other owner cache tasks run freely while downloading", async () => {
  let releaseDownload!: () => void;
  let downloadStarted!: () => void;
  const started = new Promise<void>((resolve) => { downloadStarted = resolve; });
  const gate = new Promise<void>((resolve) => { releaseDownload = resolve; });
  const events: string[] = [];

  const h = createTestHarness({
    downloadToTemp: async (_url, tempUri) => {
      events.push("download-start");
      downloadStarted();
      await gate;
      events.push("download-end");
      return { status: 200 };
    },
  });

  const loadPromise = h.loader.load("owner-1", "owner-1/receipts/slow.jpg", new AbortController().signal);
  await started;

  // Another owner-scoped cache operation must complete while the download is still stalled.
  await h.lifecycle.run("owner-1", async () => {
    events.push("other-owner-work");
  });
  assert.deepEqual(events, ["download-start", "other-owner-work"]);

  releaseDownload();
  const uri = await loadPromise;
  assert.equal(uri, "file:///cache/receipt-photos/owner-1_receipts_slow.jpg");
  assert.deepEqual(events, ["download-start", "other-owner-work", "download-end"]);
});

test("falls back to signed URL only when local download fails and cleans up temp file", async () => {
  const h = createTestHarness({
    downloadToTemp: async (_url, tempUri) => {
      h.tempFiles.add(tempUri);
      throw new Error("disk error");
    },
  });

  const result = await h.loader.load("owner-1", "owner-1/receipts/r3.jpg", new AbortController().signal);
  assert.equal(result, "https://storage.test/sign/owner-1/receipts/r3.jpg?n=1");
  assert.equal(h.tempFiles.size, 0);
  assert.equal(h.cachedFiles.size, 0);
});

test("signed URL timeout returns null and aborts inner signal", async () => {
  let innerAborted = false;
  const h = createTestHarness({
    signedUrlTimeoutMs: 25,
    createSignedUrl: (_path, _sec, signal) =>
      new Promise<string | null>((_resolve) => {
        signal.addEventListener("abort", () => { innerAborted = true; }, { once: true });
      }),
  });

  const result = await h.loader.load("owner-1", "owner-1/receipts/timeout.jpg", new AbortController().signal);
  assert.equal(result, null);
  assert.equal(innerAborted, true);
});

test("download timeout aborts the download task, cleans up temp file, and falls back to signed URL", async () => {
  let downloadAborted = false;
  const h = createTestHarness({
    downloadTimeoutMs: 25,
    downloadToTemp: (_url, tempUri, signal) => {
      h.tempFiles.add(tempUri);
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          downloadAborted = true;
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        }, { once: true });
      });
    },
  });

  const result = await h.loader.load("owner-1", "owner-1/receipts/slow-dl.jpg", new AbortController().signal);
  assert.equal(downloadAborted, true);
  assert.equal(result, "https://storage.test/sign/owner-1/receipts/slow-dl.jpg?n=1");
  assert.equal(h.tempFiles.size, 0);
});

test("caller abort cancels download and returns null without falling back to signed URL", async () => {
  let downloadAborted = false;
  let startedResolve!: () => void;
  const started = new Promise<void>((resolve) => { startedResolve = resolve; });

  const h = createTestHarness({
    downloadToTemp: (_url, tempUri, signal) => {
      h.tempFiles.add(tempUri);
      startedResolve();
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          downloadAborted = true;
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        }, { once: true });
      });
    },
  });

  const controller = new AbortController();
  const pending = h.loader.load("owner-1", "owner-1/receipts/abort.jpg", controller.signal);
  await started;
  controller.abort();
  const result = await pending;
  assert.equal(result, null);
  assert.equal(downloadAborted, true);
  // Temp file cleanup runs asynchronously inside fetchSingle's finally block.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.tempFiles.size, 0);
});

test("forceRefresh clears cached signed URL and local file, then re-signs and re-downloads", async () => {
  const h = createTestHarness();
  const path = "owner-1/receipts/retry.jpg";
  const first = await h.loader.load("owner-1", path, new AbortController().signal);
  assert.equal(first, "file:///cache/receipt-photos/owner-1_receipts_retry.jpg");
  assert.equal(h.counts().signCalls, 1);

  // Simulate a retry after Image onError: forceRefresh clears cached file + signed URL.
  const second = await h.loader.load("owner-1", path, new AbortController().signal, { forceRefresh: true });
  assert.equal(second, "file:///cache/receipt-photos/owner-1_receipts_retry.jpg");
  assert.equal(h.counts().signCalls, 2);
  assert.equal(h.counts().downloadCalls, 2);
  assert.equal(h.counts().deleteCalls, 1);
});

test("reopening a photo immediately after closing it starts a fresh read", async () => {
  let lookups = 0;
  let started!: () => void;
  const firstLookup = new Promise<void>(resolve => { started = resolve; });
  let finish!: (exists: boolean) => void;
  const gate = new Promise<boolean>(resolve => { finish = resolve; });
  const h = createTestHarness({
    fileExists: async () => {
      if (++lookups === 1) { started(); return gate; }
      return true;
    },
  });
  const path = "owner-1/receipts/reopen.jpg";
  const controller = new AbortController();
  const first = h.loader.load("owner-1", path, controller.signal);
  await firstLookup;
  controller.abort();
  const next = h.loader.load("owner-1", path, new AbortController().signal);
  finish(false);
  assert.equal(await first, null);
  assert.equal(await next, "file:///cache/receipt-photos/owner-1_receipts_reopen.jpg");
  assert.equal(lookups, 2);
});

test("retired owner lock rejection during move discards temp file and returns null", async () => {
  const h = createTestHarness({
    moveIntoCache: async () => {
      throw new Error("Owner cache is retired");
    },
  });
  const result = await h.loader.load("owner-1", "owner-1/receipts/retired.jpg", new AbortController().signal);
  assert.equal(result, null);
  assert.equal(h.tempFiles.size, 0);
});

test("cloud-receipt-gallery single-image loader never decodes the receipt-images blob or downloads inside the owner lock", () => {
  const source = readFileSync(new URL("./cloud-receipt-gallery.ts", import.meta.url), "utf8");
  const singleStart = source.indexOf("export async function loadCloudReceiptImage");
  assert.ok(singleStart > 0);
  const singleSlice = source.slice(singleStart);
  assert.doesNotMatch(singleSlice, /readOfflineCache.*"receipt-images"/);
  const downloadStart = source.indexOf("downloadToTemp:");
  const moveStart = source.indexOf("moveIntoCache:");
  assert.ok(downloadStart > 0 && moveStart > downloadStart);
  assert.doesNotMatch(source.slice(downloadStart, moveStart), /withLocalOwnerAccess/);
});
