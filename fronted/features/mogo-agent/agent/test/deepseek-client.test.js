import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDeepSeekResponsesClient,
  mogoAgentErrorKey,
} from '../providers/deepseek/client.js';

const config = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
};

test('sends one Responses request and extracts assistant text', async () => {
  const requests = [];
  const client = createDeepSeekResponsesClient({
    config,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          id: 'response-1',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: '  收到。  ' }],
            },
          ],
        }),
      };
    },
  });

  assert.deepEqual(
    await client.createResponse({ apiKey: 'secret-key', input: '你好' }),
    { id: 'response-1', text: '收到。' },
  );
  assert.equal(requests[0].url, 'https://api.deepseek.com/responses');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer secret-key');
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    model: 'deepseek-flash',
    input: '你好',
    stream: false,
  });
});

test('maps missing credentials and provider failures to stable UI keys', async () => {
  const missingKeyClient = createDeepSeekResponsesClient({
    config,
    fetchImpl: async () => assert.fail('request should not be sent'),
  });
  await assert.rejects(
    missingKeyClient.createResponse({ apiKey: '', input: '你好' }),
    error =>
      mogoAgentErrorKey(error) === 'mogoAgentApiKeyRequired' &&
      error.status === undefined,
  );

  const failedClient = createDeepSeekResponsesClient({
    config,
    fetchImpl: async () => ({ ok: false, status: 401 }),
  });
  await assert.rejects(
    failedClient.createResponse({ apiKey: 'bad-key', input: '你好' }),
    error =>
      mogoAgentErrorKey(error) === 'mogoAgentRequestFailed' &&
      error.status === 401,
  );
});
