import assert from 'node:assert/strict';
import test from 'node:test';
import {aiModelOptions, aiModelPrice, aiModelPriceShort, aiSettingsSummary, canManageAiKeys, parseAiSettingsForm} from '../src/features/admin/ai-settings-form.ts';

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

test('any Gemini model id is accepted; Google checks it when saving', () => {
  assert.equal(parseAiSettingsForm(form({...valid, model: ' gemini-4.0-flash-lite-preview '})).model, 'gemini-4.0-flash-lite-preview');
});

test('newer Google keys with dots are accepted', () => {
  assert.equal(parseAiSettingsForm(form({...valid, key: 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9'})).key, 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9');
});

test('invalid AI settings are rejected before calling the API', () => {
  for (const [field, value, code] of [['model', 'gpt-4o', 'model'], ['model', 'models/gemini-3.5-flash-lite', 'model'], ['key', 'short', 'key'], ['key', 'AIza key with spaces 0123456789abcdef', 'key'], ['revision', '0', 'revision'], ['reason', 'abc', 'reason']]) {
    assert.throws(() => parseAiSettingsForm(form({...valid, [field]: value})), new RegExp(code));
  }
});

test('only ai.keys.manage (or the bootstrap owner) may rotate keys', () => {
  assert.equal(canManageAiKeys('support', ['ai.keys.manage']), true);
  assert.equal(canManageAiKeys('owner', ['settings.read']), false);
  assert.equal(canManageAiKeys('owner'), true);
});

test('model options come from Google and always include the saved model', () => {
  const live = [{id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite'}, {id: 'gemini-3.1-flash-lite', displayName: 'Gemini 3.1 Flash-Lite'}];
  assert.deepEqual(aiModelOptions(live, 'gemini-3.5-flash-lite'), live);
  assert.deepEqual(aiModelOptions(live, 'gemini-3.0-flash-lite').map((m) => m.id), ['gemini-3.0-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  assert.deepEqual(aiModelOptions(undefined, 'gemini-3.5-flash-lite'), []);
});

test('history summary shows the model and last four characters only', () => {
  assert.equal(aiSettingsSummary({model: 'gemini-3.1-flash-lite', keyHint: 'WXYZ', keyRotated: true}), 'gemini-3.1-flash-lite · khoá …WXYZ (đã xoay)');
  assert.equal(aiSettingsSummary({model: 'gemini-3.5-flash-lite', keyHint: null}), 'gemini-3.5-flash-lite · chưa có khoá');
});

test('model prices read as USD per 1M tokens, or say Google has none', () => {
  assert.equal(aiModelPrice({id: 'gemini-3.5-flash-lite', displayName: 'x', inputPerMillion: 0.3, outputPerMillion: 2.5}), '$0,30 vào · $2,50 ra / 1M token');
  assert.equal(aiModelPrice({id: 'gemini-4-new', displayName: 'x'}), 'Chưa có giá trên trang Google');
});

test('compact price shows input / output only, or a dash when Google has none', () => {
  assert.equal(aiModelPriceShort({id: 'gemini-3.1-flash-lite', displayName: 'x', inputPerMillion: 0.25, outputPerMillion: 1.5}), '$0,25 / $1,50');
  assert.equal(aiModelPriceShort({id: 'gemini-4-new', displayName: 'x'}), 'Chưa có giá');
});
