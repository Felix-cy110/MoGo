import { ApiError } from '@mogo/core-shared';

// Read the current configuration for every send; never cache or expose the key.
export const requireAgentApiKey = async client => {
  let settings;
  try {
    settings = await client.getSettings();
    if (typeof settings?.apiKeyConfigured !== 'boolean') {
      throw new Error('Invalid Agent settings status');
    }
  } catch {
    throw new ApiError('MOGO_AGENT_SETTINGS_READ_FAILED', 'Unable to read Agent settings', 0);
  }
  if (!settings.apiKeyConfigured) {
    throw new ApiError('MOGO_AGENT_API_KEY_REQUIRED', 'API key is required', 400);
  }
};
