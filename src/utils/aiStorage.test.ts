import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEEPSEEK_BASE_URL,
  DEFAULT_DEEPSEEK_MODEL,
  formatActiveAiLabel,
  hasDeepSeekApiKey,
  parsePassageTokens,
  sanitizeAiSettings,
} from './aiStorage';
import { createInitialStoreData } from './studyEngine';

test('sanitizeAiSettings returns clean defaults and validates custom DeepSeek values', () => {
  const def = sanitizeAiSettings(null);
  assert.equal('provider' in def, false);
  assert.equal(def.deepseek.baseUrl, DEFAULT_DEEPSEEK_BASE_URL);
  assert.equal(def.deepseek.model, DEFAULT_DEEPSEEK_MODEL);
  assert.equal(def.deepseek.apiKey, '');

  const ds = sanitizeAiSettings({
    deepseek: {
      baseUrl: ' https://api.deepseek.com/v1 ',
      apiKey: ' sk-demo ',
      model: ' deepseek-reasoner ',
    },
  });
  assert.equal(ds.deepseek.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(ds.deepseek.apiKey, 'sk-demo');
  // A stored reasoner choice from an older build migrates to the single model.
  assert.equal(ds.deepseek.model, 'deepseek-flash');
  assert.equal(hasDeepSeekApiKey(ds), true);
  assert.equal(formatActiveAiLabel(ds), 'DeepSeek · DeepSeek V4.1 Flash');
});

test('parsePassageTokens splits highlighted target words safely without raw HTML', () => {
  const tokens = parsePassageTokens('We should **sustain** momentum and never **abandon** hope.');
  assert.deepEqual(tokens, [
    { text: 'We should ', highlighted: false },
    { text: 'sustain', highlighted: true },
    { text: ' momentum and never ', highlighted: false },
    { text: 'abandon', highlighted: true },
    { text: ' hope.', highlighted: false },
  ]);
});

test('AppStoreData exported for JSON backups does not contain DeepSeek API keys', () => {
  const store = createInitialStoreData();
  const serialized = JSON.stringify(store);
  assert.equal(serialized.includes('apiKey'), false);
  assert.equal(serialized.includes('deepseek'), false);
});
