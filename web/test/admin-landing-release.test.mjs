import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LANDING_APK_MAX_BYTES, LANDING_RELEASE_PAGE_SIZE, LANDING_RELEASE_PERMISSION, canPublishLanding, formatMegabytes,
  landingHasPendingJob, landingPage, landingRowAction, landingStatusView, validateApkFile, validateNotes,
} from '../src/features/admin/landing-release.ts';
import {LANDING_PUBLISH_PERMISSION, canViewAdminSection} from '../src/features/admin/admin-permissions.ts';

test('only release.landing.publish (or the bootstrap owner) sees the landing card', () => {
  assert.equal(LANDING_RELEASE_PERMISSION, LANDING_PUBLISH_PERMISSION);
  assert.equal(canPublishLanding('support', ['release.landing.publish']), true);
  assert.equal(canPublishLanding('owner', ['settings.read', 'releases.write']), false);
  assert.equal(canPublishLanding('owner'), true);
  assert.equal(canPublishLanding('support'), false);
  // The permission alone opens the settings page (which then shows only this card).
  assert.equal(canViewAdminSection('support', 'settings', ['release.landing.publish']), true);
  assert.equal(canViewAdminSection('support', 'settings', ['releases.read']), false);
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
