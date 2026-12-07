import * as FileSystem from "expo-file-system/legacy";
import { picketApi } from "@/core/api/client";
import { supabase } from "@/core/supabase/client";
import { readOfflineCache, writeOfflineCache, withLocalOwnerAccess } from "@/core/sync/offline-cache";
import { loadReceiptGallery, indexReceiptImagePaths, hydrateReceiptPreviews, type ReceiptPreview, type ReceiptImageCacheEntry } from "@/core/ui/receipt-gallery-policy";
import { calendarReceiptDay } from "@/core/ui/receipt-calendar";
import { createReceiptThumbnail } from "./receipt-thumbnail";
import {
  createReceiptPhotoLoader,
  type LoadReceiptImageOptions,
} from "./receipt-photo-loader";

export type GalleryEntry = { id: string; day: string; title: string; uri?: string; thumbnailUri?: string; path?: string; transactionId?: string | null };

const RECEIPT_PHOTO_DIR = "receipt-photos/";

function receiptPhotoDirectory(owner: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(owner)) return null;
  return FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}${RECEIPT_PHOTO_DIR}${owner}/` : null;
}

/** App-private cache file for one stored receipt photo (path already starts with the owner id). */
export function receiptPhotoFile(path: string) {
  const [owner, ...parts] = path.split("/");
  if (!parts.length || parts.some(part => !/^[\w.-]+$/.test(part) || part === "." || part === "..")) return null;
  const dir = receiptPhotoDirectory(owner);
  return dir ? `${dir}${parts.join("!")}` : null;
}

function uniquePartPath(targetUri: string) {
  return `${targetUri}.${Date.now()}-${Math.random().toString(36).slice(2, 10)}.part`;
}

async function signStoragePath(path: string, expiresInSeconds: number) {
  if (!supabase) return null;
  const signed = await supabase.storage.from("picket-media").createSignedUrl(path, expiresInSeconds);
  if (signed.error || !signed.data?.signedUrl) return null;
  return signed.data.signedUrl;
}

const photoLoader = createReceiptPhotoLoader({
  photoFile: receiptPhotoFile,
  fileExists: async (uri) => {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && (info.size ?? 1) > 0;
  },
  createSignedUrl: (path, expiresInSeconds) => signStoragePath(path, expiresInSeconds),
  downloadToTemp: async (url, tempUri, signal) => {
    const dir = tempUri.slice(0, tempUri.lastIndexOf("/") + 1);
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    const resumable = FileSystem.createDownloadResumable(url, tempUri);
    const onAbort = () => { void resumable.cancelAsync().catch(() => undefined); };
    if (signal.aborted) {
      onAbort();
      const error = new Error("Aborted");
      error.name = "AbortError";
      throw error;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const result = await resumable.downloadAsync();
      return { status: result?.status ?? 0 };
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  },
  moveIntoCache: async (owner, tempUri, targetUri) => {
    await withLocalOwnerAccess(owner, async () => {
      const dir = receiptPhotoDirectory(owner);
      if (dir) await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
      await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => undefined);
      await FileSystem.moveAsync({ from: tempUri, to: targetUri });
    });
  },
  deleteCachedFile: async (owner, targetUri) => {
    await withLocalOwnerAccess(owner, async () => {
      await FileSystem.deleteAsync(targetUri, { idempotent: true });
    });
  },
  deleteTempFile: (tempUri) => FileSystem.deleteAsync(tempUri, { idempotent: true }),
  tempPath: uniquePartPath,
});

export async function loadCloudReceiptGallery(owner: string, accessToken: string, month: string, transactionDates: Map<string, string>, signal: AbortSignal, onSnapshot?: (result: { rows: GalleryEntry[]; stale: boolean }) => void) {
  const previews = await readOfflineCache<ReceiptPreview[]>(owner, "receipt-thumbnails").then(result => Array.isArray(result?.value) ? result.value : []).catch(() => []);
  let imageRead: Promise<ReceiptImageCacheEntry[]> | null = null;
  const readCachedImages = () => imageRead ??= readOfflineCache<ReceiptImageCacheEntry[]>(owner, "receipt-images")
    .then(result => result?.value ?? []).catch(() => []);
  const publish = (rows: GalleryEntry[], stale: boolean) => {
    if (!signal.aborted) onSnapshot?.({ rows: rows.map((row) => ({ ...row })), stale });
  };
  const result = await loadReceiptGallery<GalleryEntry>(owner, {
    remote: async () => {
      if (!picketApi) throw new Error("unavailable");
      const { receipts } = await picketApi.listReceipts(accessToken, signal);
      return receipts.flatMap((r) => { const day = calendarReceiptDay(r, r.transactionId ? transactionDates.get(r.transactionId) : undefined); return day ? [{ id: r.id, day, title: r.merchant || "Hóa đơn", path: r.storagePath, transactionId: r.transactionId }] : []; });
    },
    cached: async (user) => (await readOfflineCache<GalleryEntry[]>(user, "receipt-gallery"))?.value ?? null,
    save: (user, rows) => writeOfflineCache(user, "receipt-gallery", rows),
    onCached: onSnapshot ? (rows) => publish(rows, true) : undefined,
    onRemote: onSnapshot ? (rows) => publish(rows, false) : undefined,
    hydrateCached: onSnapshot ? async (_user, rows) => {
      return hydrateReceiptPreviews(rows, previews);
    } : undefined,
  });
  if (signal.aborted) throw new Error("aborted");
  result.rows = hydrateReceiptPreviews(result.rows, previews);
  publish(result.rows, result.stale);
  const monthly = result.rows.filter(row => row.day.startsWith(month));
  if (monthly.every(row => !row.path || row.thumbnailUri)) return result;
  // Older builds kept full images in one encrypted offline record. Only open it
  // to recover an offline photo. Fresh downloads use the same per-photo cache
  // as the viewer, so opening a day never downloads the image a second time.
  const rows = result.rows;
  const legacyImages = result.stale ? indexReceiptImagePaths(await readCachedImages()) : null;
  let changed = false;
  async function persistPreviews() {
    let remaining = 2 * 1024 * 1024;
    const compact = rows.flatMap(row => {
      if (!row.path || !row.thumbnailUri || row.thumbnailUri.length > Math.min(131_104, remaining)) return [];
      remaining -= row.thumbnailUri.length;
      return [{ path: row.path, thumbnailUri: row.thumbnailUri }];
    });
    await writeOfflineCache(owner, "receipt-thumbnails", compact).catch(() => undefined);
  }
  for (const row of monthly) {
    if (signal.aborted) throw new Error("aborted");
    if (row.thumbnailUri || !row.path || !row.path.startsWith(owner + "/")) continue;
    let uri: string | null = null;
    if (result.stale) {
      const local = receiptPhotoFile(row.path);
      const info = local && await FileSystem.getInfoAsync(local).catch(() => null);
      uri = info && info.exists ? local : legacyImages?.get(row.path) ?? null;
    } else {
      uri = await photoLoader.load(owner, row.path, signal);
    }
    if (!uri || signal.aborted) continue;
    row.uri = uri;
    publish(rows, result.stale);
    try {
      const thumbnail = await withLocalOwnerAccess(owner, () => createReceiptThumbnail(uri));
      if (signal.aborted) throw new Error("aborted");
      row.thumbnailUri = thumbnail;
      changed = true;
      publish(rows, result.stale);
    } catch { /* The full photo is still available if thumbnail generation fails. */ }
  }
  if (changed && !signal.aborted) await persistPreviews();
  return result;
}

/** The selected-photo viewer, not calendar startup, reads full-size bytes. */
export async function loadCloudReceiptImage(
  owner: string,
  path: string,
  signal: AbortSignal,
  options?: LoadReceiptImageOptions,
): Promise<string | null> {
  return photoLoader.load(owner, path, signal, options);
}

/** Drops the cached signed URL for a storage path so the next load re-signs. */
export function clearCloudReceiptSignedUrl(path: string) {
  photoLoader.clearSignedUrl(path);
}

/** Drops both the cached signed URL and any cached local file for a storage path. */
export async function invalidateCloudReceiptImage(owner: string, path: string): Promise<void> {
  await photoLoader.invalidate(owner, path);
}

/** Copies a freshly uploaded local receipt image into the per-path file cache before the draft is deleted. */
export async function seedReceiptPhotoCache(
  owner: string,
  storagePath: string,
  sourceUri: string,
): Promise<string | null> {
  if (!storagePath.startsWith(`${owner}/`) || !sourceUri) return null;
  const target = receiptPhotoFile(storagePath);
  const dir = receiptPhotoDirectory(owner);
  if (!target || !dir) return null;
  const partial = uniquePartPath(target);
  let moved = false;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    await FileSystem.copyAsync({ from: sourceUri, to: partial });
    await withLocalOwnerAccess(owner, async () => {
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
      await FileSystem.moveAsync({ from: partial, to: target });
    });
    moved = true;
    return target;
  } catch {
    return null;
  } finally {
    if (!moved) {
      await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => undefined);
    }
  }
}
