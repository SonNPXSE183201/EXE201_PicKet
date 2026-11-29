import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LANDING_APK_MAX_BYTES, LANDING_APK_PART_BYTES, LANDING_RELEASE_PAGE_SIZE, planUploadParts, uploadedBytes, LANDING_RELEASE_PERMISSION, canPublishLanding, canReadReleaseRegistry, formatMegabytes,
  landingHasPendingJob, landingPage, landingRowAction, landingStatusView, validateApkFile, validateNotes,
} from '../src/features/admin/landing-release.ts';
import {LANDING_PUBLISH_PERMISSION, canViewAdminSection} from '../src/features/admin/admin-permissions.ts';

test('only release.landing.publish (or the bootstrap owner) sees the landing card', () => {
  assert.equal(LANDING_RELEASE_PERMISSION, LANDING_PUBLISH_PERMISSION);
  assert.equal(canPublishLanding('support', ['release.landing.publish']), true);
  assert.equal(canPublishLanding('owner', ['settings.read', 'releases.write']), false);
  assert.equal(canPublishLanding('owner'), true);
  assert.equal(canPublishLanding('support'), false);
  // The card lives on the Phiên bản page: the permission alone opens it, not the settings page.
  assert.equal(canViewAdminSection('support', 'releases', ['release.landing.publish']), true);
  assert.equal(canViewAdminSection('support', 'settings', ['release.landing.publish']), false);
  assert.equal(canViewAdminSection('support', 'releases', ['releases.read']), true);
  assert.equal(canViewAdminSection('support', 'releases', ['users.read']), false);
  // Without releases.read only the landing card renders (the registry RPC would be refused).
  assert.equal(canReadReleaseRegistry('support', ['release.landing.publish']), false);
  assert.equal(canReadReleaseRegistry('support', ['releases.read']), true);
  assert.equal(canReadReleaseRegistry('owner'), true);
  assert.equal(canPublishLanding('support', ['releases.read']), false);
});

test('landing publishing lives in the Phiên bản history: upload modal, no separate card or side form', async () => {
  const {readFile} = await import('node:fs/promises');
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const [actions, system, release, upload, saveActions] = await Promise.all([
    read('../src/features/admin/landing-release-actions.ts'),
    read('../src/features/admin/views/system.tsx'),
    read('../src/features/admin/components/release-admin.tsx'),
    read('../src/features/admin/components/landing-apk-upload.tsx'),
    read('../src/features/admin/payment-actions.ts'),
  ]);
  assert.doesNotMatch(actions, /\/admin\/settings/);
  assert.match(actions, /redirect\(`\/admin\/releases\?/);
  assert.doesNotMatch(system, /LandingApk/);
  // One table; "Phát hành APK" and "Thêm bản APKPure" open modals beside the heading.
  assert.match(release, /title="Lịch sử phát hành"/);
  assert.doesNotMatch(release, /Lịch sử APK landing|Ghi nhận mới/);
  assert.match(release, /<LandingUploadDialog /);
  assert.match(release, /title="Thêm bản APKPure"/);
  assert.match(release, /label: "Dung lượng"/);
  assert.match(release, /label: "Tải lên"/);
  // The upload modal cannot be closed mid-upload and closes itself when done.
  assert.match(upload, /preventClose=\{busy\}/);
  assert.match(upload, /onDone\?\.\(\)/);
  // A failed save reopens the modal it came from.
  assert.match(saveActions, /edit=\$\{id\}&` : "new=1&"/);
});

test('files are checked before a large upload starts', () => {
  assert.equal(validateApkFile({name: 'picket-1.4.2.apk', size: 63_297_701}), null);
  assert.equal(validateApkFile({name: 'PICKET.APK', size: 10}), null);
  assert.match(validateApkFile({name: 'picket.aab', size: 10}), /\.apk/);
  assert.match(validateApkFile({name: 'picket.apk', size: 0}), /rỗng/);
  assert.match(validateApkFile({name: 'picket.apk', size: LANDING_APK_MAX_BYTES + 1}), /150 MB/);
  assert.equal(validateNotes('Sửa lỗi'), null);
  assert.match(validateNotes('x'.repeat(2001)), /2000/);
});

test('status chips use the agreed Vietnamese labels and show the reason', () => {
  assert.equal(landingStatusView({status: 'verifying'}).label, 'Đang kiểm tra');
  const rejected = landingStatusView({status: 'rejected', rejectReason: 'Sai chữ ký phát hành'});
  assert.equal(rejected.label, 'Bị từ chối');
  assert.equal(rejected.tone, 'danger');
  assert.equal(rejected.detail, 'Sai chữ ký phát hành');
  assert.equal(landingStatusView({status: 'published'}).label, 'Đang phát hành');
  assert.equal(landingStatusView({status: 'superseded'}).label, 'Bản cũ');
  assert.equal(landingStatusView({status: 'publishing', isRollback: true}).label, 'Đang khôi phục');
  assert.match(landingStatusView({status: 'verified', publishError: 'Ổ đĩa đầy'}).detail, /Ổ đĩa đầy/);
});

test('verified uploads can be published, older published ones restored, one job at a time', () => {
  const current = {versionCode: 41};
  assert.equal(landingRowAction({status: 'verified', versionCode: 42}, current, false), 'publish');
  assert.equal(landingRowAction({status: 'verified', versionCode: 41}, current, false), null);
  assert.equal(landingRowAction({status: 'verified', versionCode: 5}, null, false), 'publish');
  assert.equal(landingRowAction({status: 'superseded', versionCode: 40}, current, false), 'rollback');
  assert.equal(landingRowAction({status: 'superseded', versionCode: 40}, current, true), null);
  for (const status of ['uploaded', 'verifying', 'rejected', 'published', 'publishing']) {
    assert.equal(landingRowAction({status, versionCode: 50}, current, false), null);
  }
  assert.equal(landingHasPendingJob([{status: 'published'}, {status: 'verifying'}]), true);
  assert.equal(landingHasPendingJob([{status: 'published'}, {status: 'rejected'}]), false);
});

test('paging and sizes', () => {
  assert.equal(LANDING_RELEASE_PAGE_SIZE, 5);
  assert.equal(landingPage('3'), 3);
  assert.equal(landingPage('-1'), 0);
  assert.equal(landingPage(undefined), 0);
  assert.equal(formatMegabytes(63_297_701), '63,3 MB');
  assert.equal(formatMegabytes(null), '—');
});

test('large APKs are split into parts under the 50 MB object cap', () => {
  assert.ok(LANDING_APK_PART_BYTES < 50_000_000);
  const size = 102_907_688;
  const urls = [2, 0, 1].map((index) => ({index, uploadUrl: `https://x.supabase.co/storage/v1/object/upload/sign/b/p.part00${index}?token=t`}));
  const parts = planUploadParts(size, LANDING_APK_PART_BYTES, urls);
  assert.deepEqual(parts.map((p) => p.index), [0, 1, 2]);
  assert.equal(parts[0].start, 0);
  assert.equal(parts[1].start, LANDING_APK_PART_BYTES);
  assert.equal(parts[2].end, size);
  assert.ok(parts.every((p) => p.end - p.start <= LANDING_APK_PART_BYTES));
  assert.equal(parts.reduce((sum, p) => sum + p.end - p.start, 0), size);
  assert.equal(uploadedBytes(parts, 0, 10), 10);
  assert.equal(uploadedBytes(parts, 2, 5), 2 * LANDING_APK_PART_BYTES + 5);
  assert.equal(uploadedBytes(parts, 3, 0), size);
  // Wrong count, missing index, oversize parts or non-HTTPS URLs are refused.
  assert.throws(() => planUploadParts(size, LANDING_APK_PART_BYTES, urls.slice(0, 2)), /plan/);
  assert.throws(() => planUploadParts(size, LANDING_APK_PART_BYTES, [urls[0], urls[0], urls[1]]), /plan/);
  assert.throws(() => planUploadParts(size, 60 * 1024 * 1024, urls.slice(0, 2)), /plan/);
  assert.throws(() => planUploadParts(10, LANDING_APK_PART_BYTES, [{index: 0, uploadUrl: 'http://evil.example/x'}]), /plan/);
  assert.equal(planUploadParts(10, LANDING_APK_PART_BYTES, [{index: 0, uploadUrl: 'http://127.0.0.1:54321/x'}]).length, 1);
});
