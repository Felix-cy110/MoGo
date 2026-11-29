export const mogoAgentMessages = Object.freeze({
  zh: Object.freeze({
    mogoAgentFeatureName: 'MoGo Agent',
    mogoAgentFeatureDescription: '个人 Agent，功能规划中',
    mogoAgentTitle: 'MoGo Agent',
    mogoAgentPlanning: '个人 Agent 功能规划中，具体能力将在需求确认后逐步完善。',
    mogoAgentBack: '返回魔狗百宝箱',
    mogoAgentWelcomeTitle: 'MoGo',
    mogoAgentWelcomeMessage: '从一句话开始，让想法有处安放，也有路可走。',
    mogoAgentInputPlaceholder: '给 MoGo 发消息',
    mogoAgentSend: '发送',
    mogoAgentApiKey: 'API Key',
    mogoAgentApiKeyPlaceholder: '输入 DeepSeek API Key',
    mogoAgentApiKeyHint: '仅在本次运行期间使用，不会写入本地存储。',
    mogoAgentApiKeyRequired: '请先在设置中填写 API Key',
    mogoAgentRequestFailed: '请求失败，请检查 API Key 和网络连接',
    mogoAgentEmptyResponse: '模型没有返回可显示的内容',
  }),
  en: Object.freeze({
    mogoAgentFeatureName: 'MoGo Agent',
    mogoAgentFeatureDescription: 'Personal agent in planning',
    mogoAgentTitle: 'MoGo Agent',
    mogoAgentPlanning: 'This personal agent is being planned. Its capabilities will be developed as the requirements are defined.',
    mogoAgentBack: 'Back to MoGo Toolbox',
    mogoAgentWelcomeTitle: 'MoGo',
    mogoAgentWelcomeMessage: 'Start with one sentence. Give every thought a place to land and a path forward.',
    mogoAgentInputPlaceholder: 'Message MoGo',
    mogoAgentSend: 'Send',
    mogoAgentApiKey: 'API Key',
    mogoAgentApiKeyPlaceholder: 'Enter your DeepSeek API Key',
    mogoAgentApiKeyHint: 'Used only for this app session and never written to local storage.',
    mogoAgentApiKeyRequired: 'Add your API Key in Settings first',
    mogoAgentRequestFailed: 'Request failed. Check your API Key and network connection.',
    mogoAgentEmptyResponse: 'The model returned no displayable content.',
  }),
});

export const mogoAgentErrorKey = error =>
  ({
    MOGO_AGENT_API_KEY_REQUIRED: 'mogoAgentApiKeyRequired',
    MOGO_AGENT_EMPTY_RESPONSE: 'mogoAgentEmptyResponse',
  })[error?.code] || 'mogoAgentRequestFailed';
