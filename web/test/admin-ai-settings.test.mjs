import assert from 'node:assert/strict';
import test from 'node:test';
import {AI_MODELS, aiSettingsSummary, canManageAiKeys, parseAiSettingsForm} from '../src/features/admin/ai-settings-form.ts';

const form = (fields) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) data.append(k, String(v));
  return data;
};
const key = 'AIzaTestKeyValue0123456789abcdefWXYZ';
const valid = {model: 'gemini-3.1-flash-lite', key: `  ${key} `, revision: '3', reason: ' Xoay khoá định kỳ '};

test('AI settings form becomes the API body; an empty key keeps the stored one', () => {
  assert.deepEqual(parseAiSettingsForm(form(valid)), {model: 'gemini-3.1-flash-lite', key, revision: 3, reason: 'Xoay khoá định kỳ'});
  assert.deepEqual(parseAiSettingsForm(form({...valid, key: ''})), {model: 'gemini-3.1-flash-lite', revision: 3, reason: 'Xoay khoá định kỳ'});
});

test('Gemini 2.5 Flash-Lite is no longer offered (Google returns 404 to new users)', () => {
  assert.throws(() => parseAiSettingsForm(form({...valid, model: 'gemini-2.5-flash-lite'})), /model/);
});

test('newer Google keys with dots are accepted', () => {
  assert.equal(parseAiSettingsForm(form({...valid, key: 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9'})).key, 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9');
});

test('invalid AI settings are rejected before calling the API', () => {
  for (const [field, value, code] of [['model', 'gemini-3.8-flash', 'model'], ['key', 'short', 'key'], ['key', 'AIza key with spaces 0123456789abcdef', 'key'], ['revision', '0', 'revision'], ['reason', 'abc', 'reason']]) {
    assert.throws(() => parseAiSettingsForm(form({...valid, [field]: value})), new RegExp(code));
  }
});

test('only ai.keys.manage (or the bootstrap owner) may rotate keys', () => {
  assert.equal(canManageAiKeys('support', ['ai.keys.manage']), true);
  assert.equal(canManageAiKeys('owner', ['settings.read']), false);
  assert.equal(canManageAiKeys('owner'), true);
});

test('history summary shows the model and last four characters only', () => {
  assert.equal(aiSettingsSummary({model: 'gemini-3.1-flash-lite', keyHint: 'WXYZ', keyRotated: true}), 'Gemini 3.1 Flash-Lite · khoá …WXYZ (đã xoay)');
  assert.equal(aiSettingsSummary({model: 'gemini-3.5-flash-lite', keyHint: null}), 'Gemini 3.5 Flash-Lite · chưa có khoá');
  assert.deepEqual(AI_MODELS.map((m) => m.id), ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
});
