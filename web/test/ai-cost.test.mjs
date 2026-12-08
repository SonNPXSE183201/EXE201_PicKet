import assert from 'node:assert/strict';
import test from 'node:test';
import { aiSettingsSummary, formatAiUsd, parseAiBudgetForm } from '../src/features/admin/ai-settings-form.ts';
import { canViewAdminSection } from '../src/features/admin/admin-permissions.ts';

function budgetForm(overrides) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ budgetUsd: '12.35', revision: '3', reason: '  Điều chỉnh ngân sách  ', ...overrides })) {
    if (value !== undefined) form.set(name, value);
  }
  return form;
}

test('budget accepts cents and boundary values, and an empty amount clears it', () => {
  for (const [input, expected] of [['12.35', 12.35], ['0', 0], ['100000', 100000], ['', null]]) {
    assert.deepEqual(parseAiBudgetForm(budgetForm({ budgetUsd: input })), {
      budgetUsd: expected, revision: 3, reason: 'Điều chỉnh ngân sách',
    });
  }
});

test('budget rejects missing or invalid fields before saving', () => {
  for (const [field, values, code] of [
    ['budgetUsd', [undefined, '-1', '100000.01', '0.001', 'Infinity', 'abc', '0x10'], 'budget'],
    ['reason', [undefined, '    ', 'abcd', 'a'.repeat(501)], 'reason'],
    ['revision', [undefined, '0', '1.5', '-1', 'Infinity'], 'revision'],
  ]) {
    for (const value of values) {
      assert.throws(() => parseAiBudgetForm(budgetForm({ [field]: value })), { message: code });
    }
  }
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
