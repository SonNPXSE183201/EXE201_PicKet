/* "Lịch sử phát hành" on the Phiên bản page: one table for the release registry (Play tracks,
   APKPure, landing) and the landing APK uploads from the admin portal. A landing upload that is
   already in the registry (same filename, or same versionCode on the landing channel) is shown on
   that registry row; uploads that are not public yet (Đang kiểm tra / Chờ phát hành / Bị từ chối…)
   get their own row. Newest first. */
import type { LandingReleaseRow } from "./landing-release";

export type RegistryRelease = {
  id: string;
  channel: string;
  version_name: string;
  version_code: number;
  status: string;
  bytes: number | null;
  filename: string | null;
  created_at?: string | null;
  released_at: string | null;
};

export type HistoryRow<R extends RegistryRelease = RegistryRelease> = {
  key: string;
  release?: R;
  landing?: LandingReleaseRow;
  versionName: string | null;
  versionCode: number | null;
  channel: string;
  bytes: number | null;
  sortAt: string;
};

const time = (value: string | null | undefined) => (value && !Number.isNaN(Date.parse(value)) ? Date.parse(value) : 0);

export function mergeReleaseHistory<R extends RegistryRelease>(releases: readonly R[], landing: readonly LandingReleaseRow[]): HistoryRow<R>[] {
  const used = new Set<string>();
  const rows: HistoryRow<R>[] = releases.map((release) => {
    const upload = release.channel === "landing"
      ? landing.find((l) => !used.has(l.id) && ((l.filename && l.filename === release.filename) || (l.versionCode !== null && l.versionCode === release.version_code && ["published", "superseded", "publishing"].includes(l.status))))
      : undefined;
    if (upload) used.add(upload.id);
    return {
      key: release.id,
      release,
      landing: upload,
      versionName: release.version_name,
      versionCode: release.version_code,
      channel: release.channel,
      bytes: release.bytes ?? upload?.bytes ?? null,
      sortAt: upload?.createdAt ?? release.created_at ?? release.released_at ?? "",
    };
  });
  for (const upload of landing) {
    if (used.has(upload.id)) continue;
    rows.push({
      key: `landing-${upload.id}`,
      landing: upload,
      versionName: upload.version,
      versionCode: upload.versionCode,
      channel: "landing",
      bytes: upload.bytes ?? upload.declaredBytes,
      sortAt: upload.createdAt,
    });
  }
  return rows.sort((a, b) => time(b.sortAt) - time(a.sortAt) || (b.versionCode ?? 0) - (a.versionCode ?? 0));
}

/** Text on an empty channel card: Open testing is simply not used. */
export function emptyChannelText(channel: string) {
  return channel === "play_beta" ? "Chưa dùng track này" : "Chưa có bản nào được xác minh";
}

/** Page of the merged history (`?page=`), clamped to the last page. */
export function historyPage<T>(rows: readonly T[], requested: string | undefined, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(/^\d{1,5}$/.test(requested ?? "") ? Number(requested) : 0, pageCount - 1);
  return { page, rows: rows.slice(page * pageSize, (page + 1) * pageSize) };
}
