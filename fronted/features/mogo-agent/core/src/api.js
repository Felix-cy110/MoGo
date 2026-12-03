import { ApiError, createJsonRequest } from '@mogo/core-shared';
import { createSseDecoder } from './sse.js';

export const createMoGoAgentApi = (options = {}) => {
  const { baseUrl = '', fetchImpl = globalThis.fetch } = options;
  const request = createJsonRequest({ baseUrl, fetchImpl });
  const streamRequest = async ({ input, onDelta }) => {
    if (!fetchImpl) throw new Error('fetchImpl is required');
    const url = `${baseUrl.replace(/\/$/, '')}/agent/responses/stream`;
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ input }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new ApiError(body.code || 'REQUEST_FAILED', body.message || 'Request failed', response.status);
    }
    if (!response.body?.getReader) {
      const body = await response.json();
      if (body.text && onDelta) onDelta(body.text);
      return body;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let result = null;
    let streamError = null;
    const events = createSseDecoder(({ event, data }) => {
      if (data === '[DONE]') return;
      let payload;
      try {
        payload = JSON.parse(data);
      } catch {
        streamError = new ApiError('MOGO_AGENT_REQUEST_FAILED', 'Invalid streaming response', response.status);
        return;
      }
      if (event === 'delta') {
        if (payload.text && onDelta) onDelta(payload.text);
      } else if (event === 'complete') {
        result = payload;
      } else if (event === 'error') {
        streamError = new ApiError(payload.code || 'REQUEST_FAILED', payload.message || payload.code || 'Request failed', response.status);
      }
    });

    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      events.push(decoder.decode(chunk.value, { stream: true }));
      if (streamError || result) {
        reader.cancel().catch(() => {});
        break;
      }
    }
    if (!streamError && !result) {
      events.push(decoder.decode());
      events.finish();
    }
    if (streamError) throw streamError;
    if (!result) throw new ApiError('MOGO_AGENT_REQUEST_FAILED', 'Streaming response ended unexpectedly', response.status);
    return result;
  };
  return Object.freeze({
    getSettings: () => request('/agent/settings'),
    getTurnMessages: (cursor = null) => request(
      `/agent/turns${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),
    getTurnLogs: date => request(`/agent/logs?date=${encodeURIComponent(date)}`),
    clearContext: () => request('/agent/context', { method: 'DELETE' }),
    saveSettings: apiKey =>
      request('/agent/settings', {
        method: 'PUT',
        body: JSON.stringify({ apiKey }),
      }),
    createResponse: ({ input }) =>
      request('/agent/responses', {
        method: 'POST',
        body: JSON.stringify({ input }),
      }),
    createResponseStream: streamRequest,
  });
};
