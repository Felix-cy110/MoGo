import { createJsonRequest } from '@mogo/core-shared';

export const createMoGoAgentApi = (options = {}) => {
  const request = createJsonRequest(options);
  return Object.freeze({
    createResponse: ({ apiKey, input }) =>
      request('/agent/responses', {
        method: 'POST',
        body: JSON.stringify({ apiKey, input }),
      }),
  });
};
