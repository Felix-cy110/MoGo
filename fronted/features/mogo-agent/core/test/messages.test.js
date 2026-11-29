import test from 'node:test';
import assert from 'node:assert/strict';
import { createMoGoAgentApi, mogoAgentErrorKey, mogoAgentMessages } from '../src/index.js';

test('keeps MoGo Agent messages aligned across supported languages', () => {
  assert.deepEqual(
    Object.keys(mogoAgentMessages.zh).sort(),
    Object.keys(mogoAgentMessages.en).sort(),
  );
  for (const messages of Object.values(mogoAgentMessages)) {
    assert.ok(
      Object.values(messages).every(
        message => typeof message === 'string' && message.length > 0,
      ),
    );
  }
});

test('sends Agent requests through the local backend contract', async () => {
  const calls = [];
  const api = createMoGoAgentApi({
    baseUrl: '/api',
    fetchImpl: async (url, options) => {
      calls.push([url, options]);
      return { ok: true, json: async () => ({ id: 'response-1', text: '回答' }) };
    },
  });
  assert.deepEqual(await api.createResponse({ apiKey: 'secret', input: '你好' }), {
    id: 'response-1',
    text: '回答',
  });
  assert.equal(calls[0][0], '/api/agent/responses');
  assert.deepEqual(JSON.parse(calls[0][1].body), { apiKey: 'secret', input: '你好' });
  assert.equal(mogoAgentErrorKey({ code: 'MOGO_AGENT_EMPTY_RESPONSE' }), 'mogoAgentEmptyResponse');
});
