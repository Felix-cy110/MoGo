# MoGo Agent

该 Feature 承载 MoGo personal Agent 的 C++20 核心。Web 已通过 SSE 串联 DeepSeek Responses API 的流式输出；React Native 当前仍通过 NativeCore 使用兼容的完整响应接口，两端复用同一套 application 和 provider。

## 目录

| 目录 | 说明 |
| --- | --- |
| `domain` | 平台无关的请求与响应模型 |
| `application` | Agent 用例与模型提供方接口 |
| `infrastructure/deepseek` | Responses API 请求构造、响应解析和错误归一化 |
| `infrastructure/libhv` | Web 调试后端使用的 HTTPS transport |
| `infrastructure/sqlite` | Agent Turn 与 Provider Turn 日志的异步持久化 |
| `resources/config` | DeepSeek 官方提供方与模型的非敏感配置 |
| `resources/prompts` | 基础系统提示词、Agent 认知和用户认知模板 |
| `resources/skills` | 可按需加载的 Skill |
| `resources/tools/native` | Agent 可自主调用的原生/系统工具 |
| `resources/tools/regular` | 只有关联 Skill 激活后才能使用的普通工具 |
| `resources/registries` | Skill 与普通 Tool 的多对多关系 |

所有实现细则见 [AGENTS.md](AGENTS.md)。

MoGo Agent 不建立 session。连续上下文仍由进程内 FIFO 短期记忆维护；SQLite 保存完整 Turn 历史，既支持左侧消息按 5 条进行游标分页，也支持右侧 Provider 日志按设备本地日期筛选，但不参与上下文恢复。日志写入由后台队列串行执行，不阻塞 Provider 响应主链路。
