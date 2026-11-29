import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyChannelText, historyPage, mergeReleaseHistory} from '../src/features/admin/release-history.ts';

const registry = (id, channel, code, created, extra = {}) => ({
  id, channel, version_name: `1.4.${code - 40}`, version_code: code, status: 'live', bytes: null, filename: null,
  created_at: created, released_at: created, ...extra,
});
const upload = (id, status, code, created, extra = {}) => ({
  id, status, version: code ? `1.4.${code - 40}` : null, versionCode: code, filename: code ? `picket-1.4.${code - 40}-${code}-20261130-aaaaaaaa.apk` : null,
  sha256: null, bytes: code ? 102_907_688 : null, declaredBytes: 102_907_688, notes: '', rejectReason: null, publishError: null,
  createdBy: 'owner@example.test', createdAt: created, publishedAt: null, ...extra,
});

test('a published landing upload is shown on its registry row, others get their own row', () => {
  const rows = mergeReleaseHistory(
    [
      registry('r-prod', 'play_production', 41, '2026-11-29T10:00:00Z'),
      registry('r-land', 'landing', 41, '2026-11-29T12:00:00Z', {filename: 'picket-1.4.1-41-20261130-aaaaaaaa.apk', bytes: null}),
    ],
    [
      upload('u-pub', 'published', 41, '2026-11-29T11:00:00Z'),
      upload('u-check', 'verifying', null, '2026-11-30T08:00:00Z'),
      upload('u-bad', 'rejected', null, '2026-11-28T08:00:00Z', {rejectReason: 'Sai chữ ký'}),
    ],
  );
  assert.equal(rows.length, 4, 'the published upload merges into the landing registry row');
  const landingRow = rows.find((r) => r.release?.id === 'r-land');
  assert.equal(landingRow.landing.id, 'u-pub');
  assert.equal(landingRow.bytes, 102_907_688, 'size comes from the upload when the registry has none');
  assert.equal(rows.find((r) => r.release?.id === 'r-prod').landing, undefined, 'Play rows never take a landing upload');
  // Newest first: the pending check, then the landing row (uploaded 11:00), production (10:00), the rejected one.
  assert.deepEqual(rows.map((r) => r.key), ['landing-u-check', 'r-land', 'r-prod', 'landing-u-bad']);
  assert.equal(rows[0].channel, 'landing');
  assert.equal(rows[0].bytes, 102_907_688, 'declared size until the worker measures it');
});

test('same versionCode on landing matches when the filename is not recorded yet', () => {
  const rows = mergeReleaseHistory([registry('r-land', 'landing', 41, '2026-11-29T12:00:00Z')], [upload('u-old', 'superseded', 41, '2026-11-20T00:00:00Z')]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].landing.id, 'u-old');
  // A verified (not yet public) upload with the same code is a separate row.
  const pending = mergeReleaseHistory([registry('r-land', 'landing', 41, '2026-11-29T12:00:00Z')], [upload('u-new', 'verified', 41, '2026-11-30T00:00:00Z', {filename: 'other.apk'})]);
  assert.equal(pending.length, 2);
});

test('paging is clamped and Open testing explains it is unused', () => {
  const items = Array.from({length: 30}, (_, i) => i);
  assert.deepEqual(historyPage(items, '1', 25).rows, [25, 26, 27, 28, 29]);
  assert.equal(historyPage(items, '9', 25).page, 1);
  assert.equal(historyPage(items, 'x', 25).page, 0);
  assert.equal(emptyChannelText('play_beta'), 'Chưa dùng track này');
  assert.equal(emptyChannelText('apkpure'), 'Chưa có bản nào được xác minh');
});
