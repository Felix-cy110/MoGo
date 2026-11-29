import providerConfig from '../../config/provider.json' with { type: 'json' };

export class MoGoAgentProviderError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'MoGoAgentProviderError';
    this.code = code;
    this.status = status;
  }
}

const readOutputText = response => {
  if (typeof response?.output_text === 'string') {
    return response.output_text.trim();
  }

  return (response?.output || [])
    .flatMap(item => item?.content || [])
    .filter(item => item?.type === 'output_text' && typeof item.text === 'string')
    .map(item => item.text.trim())
    .filter(Boolean)
    .join('\n\n');
};

export const createDeepSeekResponsesClient = ({
  fetchImpl = globalThis.fetch,
  config = providerConfig,
} = {}) => {
  if (!fetchImpl) throw new Error('fetchImpl is required');

  return Object.freeze({
    async createResponse({ apiKey, input }) {
      if (!apiKey?.trim()) {
        throw new MoGoAgentProviderError('MOGO_AGENT_API_KEY_REQUIRED');
      }

      let response;
      try {
        response = await fetchImpl(
          `${config.baseUrl.replace(/\/$/, '')}/responses`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey.trim()}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: config.model,
              input,
              stream: false,
            }),
          },
        );
      } catch {
        throw new MoGoAgentProviderError('MOGO_AGENT_REQUEST_FAILED');
      }

      if (!response.ok) {
        throw new MoGoAgentProviderError(
          'MOGO_AGENT_REQUEST_FAILED',
          response.status,
        );
      }

      const body = await response.json().catch(() => null);
      const text = readOutputText(body);
      if (!text) {
        throw new MoGoAgentProviderError('MOGO_AGENT_EMPTY_RESPONSE');
      }

      return Object.freeze({ id: body.id || null, text });
    },
  });
};

export const mogoAgentErrorKey = error =>
  ({
    MOGO_AGENT_API_KEY_REQUIRED: 'mogoAgentApiKeyRequired',
    MOGO_AGENT_EMPTY_RESPONSE: 'mogoAgentEmptyResponse',
  })[error?.code] || 'mogoAgentRequestFailed';
