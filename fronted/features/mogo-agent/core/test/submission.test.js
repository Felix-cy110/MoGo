import assert from 'node:assert/strict';
import test from 'node:test';
import { mogoAgentErrorKey, requireAgentApiKey } from '../src/index.js';

test('each submission reads current key status without requesting a response', async () => {
  let configured = false;
  let reads = 0;
  const client = { getSettings: async () => {
    reads += 1;
    return { apiKeyConfigured: configured };
  } };
  await assert.rejects(requireAgentApiKey(client), { code: 'MOGO_AGENT_API_KEY_REQUIRED' });
  configured = true;
  await requireAgentApiKey(client);
  configured = false;
  await assert.rejects(requireAgentApiKey(client), { code: 'MOGO_AGENT_API_KEY_REQUIRED' });
  assert.equal(reads, 3);
});

test('missing, malformed or unreadable settings block submission with a localized error', async () => {
  for (const getSettings of [
    async () => null,
    async () => ({}),
    async () => ({ apiKeyConfigured: 'true' }),
    async () => { throw new Error('read failed'); },
  ]) {
    await assert.rejects(requireAgentApiKey({ getSettings }), error => {
      assert.equal(mogoAgentErrorKey(error), 'mogoAgentSettingsLoadFailed');
      return true;
    });
  }
});
