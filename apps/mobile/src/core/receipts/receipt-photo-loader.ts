export const RECEIPT_SIGNED_URL_SECONDS = 1800;
export const RECEIPT_SIGNED_URL_REUSE_MS = (RECEIPT_SIGNED_URL_SECONDS - 300) * 1000;
export const RECEIPT_SIGNED_URL_TIMEOUT_MS = 10_000;
export const RECEIPT_DOWNLOAD_TIMEOUT_MS = 20_000;

export type ReceiptPhotoDownloadResult = {
  status: number;
};

export type ReceiptPhotoLoaderDeps = {
  now?: () => number;
  signedUrlTimeoutMs?: number;
  downloadTimeoutMs?: number;
  photoFile(path: string): string | null;
  fileExists(uri: string): Promise<boolean>;
  createSignedUrl(path: string, expiresInSeconds: number, signal: AbortSignal): Promise<string | null>;
  downloadToTemp(url: string, tempUri: string, signal: AbortSignal): Promise<ReceiptPhotoDownloadResult>;
  moveIntoCache(owner: string, tempUri: string, targetUri: string): Promise<void>;
  deleteCachedFile(owner: string, targetUri: string): Promise<void>;
  deleteTempFile(tempUri: string): Promise<void>;
  tempPath(targetUri: string): string;
};

export type LoadReceiptImageOptions = {
  forceRefresh?: boolean;
};

type SignedUrlEntry = {
  url: string;
  expiresAt: number;
};

type InFlightEntry = {
  promise: Promise<string | null>;
  controller: AbortController;
  waiters: number;
};

class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

export function raceWithTimeoutAndAbort<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  callerSignal: AbortSignal,
): Promise<T> {
  if (callerSignal.aborted) {
    const error = new Error("Aborted");
    error.name = "AbortError";
    return Promise.reject(error);
  }
  const controller = new AbortController();
  let settled = false;
  let rejectRace!: (error: Error) => void;
  const racePromise = new Promise<never>((_resolve, reject) => {
    rejectRace = reject;
  });
  const onAbort = () => {
    if (settled) return;
    settled = true;
    const error = new Error("Aborted");
    error.name = "AbortError";
    rejectRace(error);
    controller.abort();
  };
  const onTimeout = () => {
    if (settled) return;
    settled = true;
    rejectRace(new TimeoutError("Timed out"));
    controller.abort();
  };
  const timer = setTimeout(onTimeout, timeoutMs);
  callerSignal.addEventListener("abort", onAbort, { once: true });
  return Promise.race([work(controller.signal), racePromise]).finally(() => {
    settled = true;
    clearTimeout(timer);
    callerSignal.removeEventListener("abort", onAbort);
  });
}

function isRetiredError(error: unknown) {
  return error instanceof Error && /retired/i.test(error.message);
}

/**
 * Coordinates single-receipt photo loading without holding the owner FIFO lock
 * during network calls, without decoding the legacy multi-megabyte base64 blob,
 * and without downloading the same image twice.
 */
export function createReceiptPhotoLoader(deps: ReceiptPhotoLoaderDeps) {
  const now = deps.now ?? Date.now;
  const signedUrlTimeoutMs = deps.signedUrlTimeoutMs ?? RECEIPT_SIGNED_URL_TIMEOUT_MS;
  const downloadTimeoutMs = deps.downloadTimeoutMs ?? RECEIPT_DOWNLOAD_TIMEOUT_MS;
  const signedUrls = new Map<string, SignedUrlEntry>();
  const inFlight = new Map<string, InFlightEntry>();

  function clearSignedUrl(path: string) {
    signedUrls.delete(path);
  }

  async function invalidate(owner: string, path: string): Promise<void> {
    signedUrls.delete(path);
    if (!path.startsWith(`${owner}/`)) return;
    const local = deps.photoFile(path);
    if (!local) return;
    try {
      await deps.deleteCachedFile(owner, local);
    } catch {
      /* Cache deletion is best effort; next load will re-sign and overwrite. */
    }
  }

  async function resolveSignedUrl(path: string, signal: AbortSignal, forceRefresh: boolean): Promise<string | null> {
    if (!forceRefresh) {
      const remembered = signedUrls.get(path);
      if (remembered && remembered.expiresAt > now()) return remembered.url;
    }
    try {
      const url = await raceWithTimeoutAndAbort(
        (innerSignal) => deps.createSignedUrl(path, RECEIPT_SIGNED_URL_SECONDS, innerSignal),
        signedUrlTimeoutMs,
        signal,
      );
      if (!url || signal.aborted) return null;
      signedUrls.set(path, { url, expiresAt: now() + RECEIPT_SIGNED_URL_REUSE_MS });
      return url;
    } catch {
      return null;
    }
  }

  async function fetchSingle(
    owner: string,
    path: string,
    signal: AbortSignal,
    forceRefresh: boolean,
  ): Promise<string | null> {
    if (!path.startsWith(`${owner}/`) || signal.aborted) return null;
    const local = deps.photoFile(path);

    if (forceRefresh) {
      signedUrls.delete(path);
      if (local) {
        try {
          await deps.deleteCachedFile(owner, local);
        } catch (error) {
          if (isRetiredError(error)) return null;
        }
      }
      if (signal.aborted) return null;
    } else if (local) {
      const exists = await deps.fileExists(local).catch(() => false);
      if (signal.aborted) return null;
      if (exists) return local;
    }

    const signedUrl = await resolveSignedUrl(path, signal, forceRefresh);
    if (!signedUrl || signal.aborted) return null;
    if (!local) return signedUrl;

    const tempUri = deps.tempPath(local);
    let moved = false;
    try {
      // Download strictly outside the owner FIFO lock with a bounded timeout and abort.
      const download = await raceWithTimeoutAndAbort(
        (innerSignal) => deps.downloadToTemp(signedUrl, tempUri, innerSignal),
        downloadTimeoutMs,
        signal,
      );
      if (signal.aborted) return null;
      if (download.status !== 200) {
        // Non-200 likely means an expired/broken signed URL; drop it so retry re-signs.
        signedUrls.delete(path);
        return signedUrl;
      }
      // Acquire the owner lock ONLY for the short local move into the cache target.
      await deps.moveIntoCache(owner, tempUri, local);
      moved = true;
      return signal.aborted ? null : local;
    } catch (error) {
      if (signal.aborted) return null;
      if (isRetiredError(error)) return null;
      // Fall back to the signed URL only when local download/caching failed.
      return signedUrl;
    } finally {
      if (!moved) {
        await deps.deleteTempFile(tempUri).catch(() => undefined);
      }
    }
  }

  async function load(
    owner: string,
    path: string,
    signal: AbortSignal,
    options?: LoadReceiptImageOptions,
  ): Promise<string | null> {
    if (!path.startsWith(`${owner}/`) || signal.aborted) return null;
    const forceRefresh = Boolean(options?.forceRefresh);
    const key = `${owner}:${path}`;

    if (forceRefresh) {
      signedUrls.delete(path);
      const stale = inFlight.get(key);
      if (stale) {
        stale.controller.abort();
        inFlight.delete(key);
      }
    }

    let entry = forceRefresh ? undefined : inFlight.get(key);
    if (entry?.controller.signal.aborted) entry = undefined;
    if (!entry) {
      const controller = new AbortController();
      const created: InFlightEntry = {
        controller,
        waiters: 0,
        promise: Promise.resolve(null),
      };
      created.promise = fetchSingle(owner, path, controller.signal, forceRefresh).finally(() => {
        if (inFlight.get(key) === created) inFlight.delete(key);
      });
      inFlight.set(key, created);
      entry = created;
    }

    entry.waiters += 1;
    let decremented = false;
    const releaseWaiter = () => {
      if (decremented) return;
      decremented = true;
      entry.waiters -= 1;
      if (entry.waiters <= 0) entry.controller.abort();
    };

    return new Promise<string | null>((resolve) => {
      const onCallerAbort = () => {
        releaseWaiter();
        resolve(null);
      };
      if (signal.aborted) {
        onCallerAbort();
        return;
      }
      signal.addEventListener("abort", onCallerAbort, { once: true });
      void entry.promise.then(
        (result) => resolve(signal.aborted ? null : result),
        () => resolve(null),
      ).finally(() => signal.removeEventListener("abort", onCallerAbort));
    });
  }

  return {
    load,
    clearSignedUrl,
    invalidate,
    resetForTests() {
      signedUrls.clear();
      inFlight.clear();
    },
  };
}
