import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMoGoAgentApi,
  extractCollapsibleJsonSegmentsForDisplay,
  extractJsonStringFieldForDisplay,
  formatAgentLogDate,
  formatJsonForDisplay,
  formatPerformanceJsonForDisplay,
  mogoAgentErrorKey,
  mogoAgentMessages,
} from '../src/index.js';

test('formats Provider JSON for logs without discarding invalid raw content', () => {
  assert.equal(
    formatJsonForDisplay('{"input":[{"role":"user","content":"你好"}]}'),
    [
      '{',
      '  "input": [',
      '    {',
      '      "role": "user",',
      '      "content": "你好"',
      '    }',
      '  ]',
      '}',
    ].join('\n'),
  );
  assert.equal(formatJsonForDisplay('{invalid json'), '{invalid json');
});

test('extracts a multiline instructions field without changing the remaining request JSON', () => {
  assert.deepEqual(
    extractJsonStringFieldForDisplay(
      '{"instructions":"# System\\n\\nBe direct.","model":"deepseek-flash","stream":true}',
      'instructions',
    ),
    {
      value: '# System\n\nBe direct.',
      fieldsBefore: '',
      fieldsAfter: [
        '  "model": "deepseek-flash",',
        '  "stream": true',
      ].join('\n'),
    },
  );
  assert.equal(
    extractJsonStringFieldForDisplay('{invalid json', 'instructions'),
    null,
  );
  assert.equal(
    extractJsonStringFieldForDisplay('{"instructions":[]}', 'instructions'),
    null,
  );
  assert.deepEqual(
    extractJsonStringFieldForDisplay(
      '{"id":"response-1","instructions":"System","status":"completed"}',
      'instructions',
    ),
    {
      value: 'System',
      fieldsBefore: '  "id": "response-1"',
      fieldsAfter: '  "status": "completed"',
    },
  );
});

test('extracts collapsible instructions and tools segments while preserving field order and trailing commas', () => {
  const payload = JSON.stringify({
    model: 'deepseek-flash',
    instructions: '# System\n\nRule 1',
    stream: true,
    tools: [
      { type: 'function', name: 'time_now' },
      { type: 'function', name: 'calc_eval' },
    ],
    input: [{ role: 'user', content: 'hi' }],
  });

  assert.deepEqual(extractCollapsibleJsonSegmentsForDisplay(payload), [
    {
      kind: 'json',
      text: '  "model": "deepseek-flash"',
      hasTrailingComma: true,
    },
    {
      kind: 'field',
      name: 'instructions',
      valueType: 'string',
      content: '# System\n\nRule 1',
      hasTrailingComma: true,
    },
    {
      kind: 'json',
      text: '  "stream": true',
      hasTrailingComma: true,
    },
    {
      kind: 'field',
      name: 'tools',
      valueType: 'array',
      content: [
        '{',
        '  "type": "function",',
        '  "name": "time_now"',
        '},',
        '{',
        '  "type": "function",',
        '  "name": "calc_eval"',
        '}',
      ].join('\n'),
      hasTrailingComma: true,
    },
    {
      kind: 'json',
      text: [
        '  "input": [',
        '    {',
        '      "role": "user",',
        '      "content": "hi"',
        '    }',
        '  ]',
      ].join('\n'),
      hasTrailingComma: false,
    },
  ]);

  assert.deepEqual(
    extractCollapsibleJsonSegmentsForDisplay(
      '{"instructions":"Sys","tools":[]}',
    ),
    [
      {
        kind: 'field',
        name: 'instructions',
        valueType: 'string',
        content: 'Sys',
        hasTrailingComma: true,
      },
      {
        kind: 'field',
        name: 'tools',
        valueType: 'array',
        content: '',
        hasTrailingComma: false,
      },
    ],
  );

  assert.equal(extractCollapsibleJsonSegmentsForDisplay('{invalid json'), null);
  assert.equal(extractCollapsibleJsonSegmentsForDisplay('[1, 2]'), null);
  assert.equal(extractCollapsibleJsonSegmentsForDisplay('{"model":"deepseek-flash"}'), null);
  assert.equal(extractCollapsibleJsonSegmentsForDisplay('{"tools":"not-array"}'), null);
});

test('formats cache hit rates with two decimal places in performance logs', () => {
  assert.equal(
    formatPerformanceJsonForDisplay({
      time_cost: { TTFT: 120, TTLT: 360 },
      kv_cache: { cache_hit_rate: 0 },
    }),
    [
      '{',
      '  "time_cost": {',
      '    "TTFT": 120,',
      '    "TTLT": 360',
      '  },',
      '  "kv_cache": {',
      '    "cache_hit_rate": 0.00',
      '  }',
      '}',
    ].join('\n'),
  );
  assert.match(
    formatPerformanceJsonForDisplay({ kv_cache: { cache_hit_rate: 0.756 } }),
    /"cache_hit_rate": 0\.76/,
  );
  assert.match(
    formatPerformanceJsonForDisplay({ kv_cache: { cache_hit_rate: null } }),
    /"cache_hit_rate": null/,
  );
});

test('formats Agent log dates in the device local calendar', () => {
  assert.equal(formatAgentLogDate(new Date(2026, 0, 2, 23, 59)), '2026-01-02');
});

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
      return {
        ok: true,
        json: async () =>
          url.endsWith('/agent/settings')
            ? { apiKeyConfigured: true }
            : url.includes('/agent/turns')
              ? {
                items: [{
                  id: 1,
                  input: '你好',
                  output: '回答',
                  status: 'complete',
                }],
                nextCursor: '1',
              }
            : url.includes('/agent/logs?')
              ? [{
                id: 1,
                input: '你好',
                output: '回答',
                status: 'complete',
                providerTurns: [],
              }]
              : url.endsWith('/agent/context')
                ? { cleared: true }
                : {
                  id: 'response-1',
                  text: '回答',
                  providerTurns: [{
                    requestJson: '{"input":[{"role":"user","content":"你好"}]}',
                    responseJson: '{"id":"response-1","output_text":"回答"}',
                  }],
                },
      };
    },
  });
  assert.deepEqual(await api.getSettings(), { apiKeyConfigured: true });
  assert.equal(calls[0][0], '/api/agent/settings');
  assert.deepEqual(await api.getTurnMessages(), {
    items: [{
      id: 1,
      input: '你好',
      output: '回答',
      status: 'complete',
    }],
    nextCursor: '1',
  });
  assert.equal(calls[1][0], '/api/agent/turns');
  await api.getTurnMessages('older cursor');
  assert.equal(calls[2][0], '/api/agent/turns?cursor=older%20cursor');
  assert.deepEqual(await api.getTurnLogs('2026-12-01'), [{
    id: 1,
    input: '你好',
    output: '回答',
    status: 'complete',
    providerTurns: [],
  }]);
  assert.equal(calls[3][0], '/api/agent/logs?date=2026-12-01');
  assert.deepEqual(await api.clearContext(), { cleared: true });
  assert.equal(calls[4][0], '/api/agent/context');
  assert.equal(calls[4][1].method, 'DELETE');
  assert.deepEqual(await api.saveSettings('secret'), { apiKeyConfigured: true });
  assert.equal(calls[5][0], '/api/agent/settings');
  assert.deepEqual(JSON.parse(calls[5][1].body), { apiKey: 'secret' });
  assert.deepEqual(await api.createResponse({ input: '你好' }), {
    id: 'response-1',
    text: '回答',
    providerTurns: [{
      requestJson: '{"input":[{"role":"user","content":"你好"}]}',
      responseJson: '{"id":"response-1","output_text":"回答"}',
    }],
  });
  assert.equal(calls[6][0], '/api/agent/responses');
  assert.deepEqual(JSON.parse(calls[6][1].body), { input: '你好' });
  await api.submitInput({
    requestId: 'input-call-1',
    selectedOptionId: 'simple',
    customInput: null,
  });
  assert.equal(calls[7][0], '/api/agent/responses/continue');
  assert.deepEqual(JSON.parse(calls[7][1].body), {
    requestId: 'input-call-1',
    selectedOptionId: 'simple',
    customInput: null,
  });
  assert.equal(mogoAgentErrorKey({ code: 'MOGO_AGENT_EMPTY_RESPONSE' }), 'mogoAgentEmptyResponse');
  assert.equal(
    mogoAgentErrorKey({ code: 'MOGO_AGENT_CONTEXT_TOO_LARGE' }),
    'mogoAgentContextTooLarge',
  );
  assert.equal(
    mogoAgentErrorKey({ code: 'MOGO_AGENT_RATE_LIMITED' }),
    'mogoAgentRateLimited',
  );
  assert.equal(
    mogoAgentErrorKey({ code: 'MOGO_AGENT_AUTH_FAILED' }),
    'mogoAgentAuthFailed',
  );
});

test('returns an ask_for_input request and submits the answer through the continuation stream', async () => {
  const responses = [
    'event: input_required\ndata: {"status":"requires_input","id":null,"text":"","providerTurns":[{"requestJson":"{}","responseJson":"{}"}],"inputRequest":{"id":"input-call-1","question":"选择方案","options":[{"id":"simple","label":"简洁"}],"allowCustomInput":true}}\n\n',
    'event: complete\ndata: {"status":"completed","id":"response-2","text":"已继续","providerTurns":[],"inputRequest":null}\n\n',
  ];
  const calls = [];
  const api = createMoGoAgentApi({
    baseUrl: '/api',
    fetchImpl: async (url, options) => {
      calls.push([url, options]);
      const encoded = new TextEncoder().encode(responses.shift());
      let read = false;
      return {
        ok: true,
        status: 200,
        body: {
          getReader: () => ({
            read: async () => {
              if (read) return { done: true };
              read = true;
              return { done: false, value: encoded };
            },
            cancel: async () => {},
          }),
        },
      };
    },
  });

  const paused = await api.createResponseStream({ input: '帮我选择' });
  assert.equal(paused.status, 'requires_input');
  assert.equal(paused.inputRequest.question, '选择方案');
  const completed = await api.submitInputStream({
    answer: { requestId: paused.inputRequest.id, selectedOptionId: 'simple', customInput: null },
  });
  assert.equal(completed.status, 'completed');
  assert.equal(completed.text, '已继续');
  assert.equal(calls[0][0], '/api/agent/responses/stream');
  assert.equal(calls[1][0], '/api/agent/responses/continue/stream');
});

test('streams Agent response deltas and returns the completed Provider trace', async () => {
  const encoded = [
    'event: delta\ndata: {"text":"你"}\n\n',
    'event: del',
    'ta\ndata: {"text":"好"}\n\nevent: complete\ndata: {"id":"response-1","text":"你好","providerTurns":[]}\n\n',
  ].map(value => new TextEncoder().encode(value));
  let index = 0;
  let cancelled = false;
  const deltas = [];
  const api = createMoGoAgentApi({
    baseUrl: '/api',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => {
            if (index < encoded.length) return { done: false, value: encoded[index++] };
            throw new Error('stream should not be read after the complete event');
          },
          cancel: async () => {
            cancelled = true;
          },
        }),
      },
    }),
  });

  const response = await api.createResponseStream({
    input: '测试',
    onDelta: delta => deltas.push(delta),
  });

  assert.deepEqual(deltas, ['你', '好']);
  assert.equal(cancelled, true);
  assert.deepEqual(response, {
    id: 'response-1',
    text: '你好',
    providerTurns: [],
  });
});
