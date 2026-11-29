# MoGo Agent Core

该目录用于构建 MoGo 的 personal Agent。当前阶段先固定可扩展目录、提示词分层、Skill/Tool 注册关系和 DeepSeek Responses API 边界，不包含真实模型调用实现。

## 目录

| 目录 | 说明 |
| --- | --- |
| `config` | DeepSeek 官方提供方与模型的非敏感配置 |
| `prompts` | 基础系统提示词、Agent 认知和用户认知模板 |
| `skills` | 可按需加载的 Skill |
| `tools/native` | Agent 可自主调用的原生/系统工具 |
| `tools/regular` | 只有关联 Skill 激活后才能使用的普通工具 |
| `registries` | Skill 与普通 Tool 的多对多关系 |
| `providers` | Responses API 请求、响应和流式事件适配 |
| `runtime` | Agent 会话和工具循环编排 |
| `test` | 目录完整性、契约和运行时测试 |

所有实现细则见 [AGENTS.md](AGENTS.md)。
