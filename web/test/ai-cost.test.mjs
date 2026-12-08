import assert from 'node:assert/strict';
import test from 'node:test';
import { aiSettingsSummary, formatAiUsd, formatVnd, parseAiSpendCapForm, sanitizeVndInput } from '../src/features/admin/ai-settings-form.ts';
import { canViewAdminSection } from '../src/features/admin/admin-permissions.ts';

function budgetForm(overrides) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ revision: '3', reason: '  Điều chỉnh ngân sách  ', ...overrides })) {
    if (value !== undefined) form.set(name, value);
  }
  return form;
}

test('Google spend cap takes whole VND with thousands dots, and empty clears it', () => {
  const form = (spendCapVnd) => budgetForm({ spendCapVnd });
  for (const [input, expected] of [['150.000', 150000], ['150000', 150000], ['1 000 000', 1000000], ['', null]]) {
    assert.deepEqual(parseAiSpendCapForm(form(input)), { spendCapVnd: expected, revision: 3, reason: 'Điều chỉnh ngân sách' });
  }
  for (const value of [undefined, '0', '-5', '150,5', 'abc', '1e6', '1.000.000.001', '00150']) {
    assert.throws(() => parseAiSpendCapForm(form(value)), { message: 'cap' });
  }
  for (const [typed, kept] of [['-150.000 đ', '150000'], ['abc', ''], ['007', '7']]) {
    assert.equal(sanitizeVndInput(typed), kept);
  }
  assert.equal(formatVnd(150000), '150.000 ₫');
  assert.equal(aiSettingsSummary({ spendCapVnd: 150000 }), 'Giới hạn Google 150.000 ₫/tháng');
  assert.equal(aiSettingsSummary({ spendCapVnd: null }), 'Xoá giới hạn chi phí Google');
});

test('USD estimates retain small amounts with Vietnamese separators', () => {
  for (const [amount, label] of [[0, '$0'], [0.000001, '< $0,0001'], [0.0034, '$0,0034'], [1.25, '$1,25'], [120, '$120'], [100000, '$100.000']]) {
    assert.equal(formatAiUsd(amount), label);
  }
});

test('history distinguishes a zero budget from a cleared budget', () => {
  assert.equal(aiSettingsSummary({ budgetUsd: 12.35 }), 'Ngân sách $12,35/tháng');
  assert.equal(aiSettingsSummary({ budgetUsd: 0 }), 'Ngân sách $0/tháng');
  assert.equal(aiSettingsSummary({ budgetUsd: null }), 'Không đặt ngân sách');
});

test('AI section uses its own permission and the bootstrap owner fallback', () => {
  assert.equal(canViewAdminSection('staff', 'ai', ['ai.keys.manage']), true);
  assert.equal(canViewAdminSection('owner', 'ai', ['settings.read']), false);
  assert.equal(canViewAdminSection('owner', 'ai'), true);
});
