import { createJsonRequest } from '@mogo/core-shared';

export const createMoGoAgentApi = (options = {}) => {
  const request = createJsonRequest(options);
  return Object.freeze({
    getSettings: () => request('/agent/settings'),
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
  });
};
