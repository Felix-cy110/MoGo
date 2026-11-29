# MoGo Agent

该 Feature 承载 MoGo personal Agent 的 C++20 核心。当前已实现一次用户输入对应一次 DeepSeek Responses API 非流式响应的最小闭环；Web 通过 libhv HTTP Adapter 调用，React Native 通过 NativeCore 调用同一套 application 和 provider。

## 目录

| 目录 | 说明 |
| --- | --- |
| `domain` | 平台无关的请求与响应模型 |
| `application` | Agent 用例与模型提供方接口 |
| `infrastructure/deepseek` | Responses API 请求构造、响应解析和错误归一化 |
| `infrastructure/libhv` | Web 调试后端使用的 HTTPS transport |
| `resources/config` | DeepSeek 官方提供方与模型的非敏感配置 |
| `resources/prompts` | 基础系统提示词、Agent 认知和用户认知模板 |
| `resources/skills` | 可按需加载的 Skill |
| `resources/tools/native` | Agent 可自主调用的原生/系统工具 |
| `resources/tools/regular` | 只有关联 Skill 激活后才能使用的普通工具 |
| `resources/registries` | Skill 与普通 Tool 的多对多关系 |

所有实现细则见 [AGENTS.md](AGENTS.md)。
