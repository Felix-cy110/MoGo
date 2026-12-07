# MoGo Agent

该 Feature 承载 MoGo personal Agent 的 C++20 核心。Web 已通过 SSE 串联 DeepSeek Responses API 的流式输出；React Native 当前仍通过 NativeCore 使用兼容的完整响应接口，两端复用同一套 application 和 provider。

## 目录

| 目录 | 说明 |
| --- | --- |
| `domain` | 平台无关的请求与响应模型 |
| `application` | Agent 用例与模型提供方接口 |
| `application/src/tools` | 原生 Tool 的平台无关执行逻辑 |
| `infrastructure/prompts` | 按 manifest 装载构建内置的基础提示词 |
| `infrastructure/tools` | 装载构建内置的 Tool、Skill 和授权注册表 |
| `infrastructure/deepseek` | Responses API 请求构造、响应解析和错误归一化 |
| `infrastructure/libhv` | Web 调试后端使用的 HTTPS transport |
| `infrastructure/sqlite` | Agent Turn 与 Provider Turn 日志的异步持久化 |
| `resources/config` | DeepSeek 官方提供方与模型的非敏感配置 |
| `resources/prompts` | 基础系统提示词、Agent 认知和用户认知模板 |
| `resources/skills` | 可按需加载的 Skill |
| `resources/tools` | Tool 统一目录、状态文档和分类入口 |
| `resources/tools/native` | Agent 可自主调用的原生/系统工具 |
| `resources/tools/regular` | 只有关联 Skill 激活后才能使用的普通工具 |
| `resources/registries` | Skill 与普通 Tool 的多对多关系 |

所有实现细则见 [AGENTS.md](AGENTS.md)，用户功能设计原话见
[PRODUCT_DESIGN.md](PRODUCT_DESIGN.md)。

MoGo Agent 不提供多 Session 管理，所有成功 Turn 属于唯一的全局连续会话。运行时从 SQLite 恢复最近的成功 Turn，并在进程内按 FIFO 维护上下文；同一份完整 Turn 历史支持左侧消息按 5 条游标分页，Provider 子日志支持右侧按设备本地日期筛选。写入由后台队列串行执行，不阻塞 Provider 响应主链路。

基础提示词在 CMake 配置阶段根据 `resources/prompts/manifest.json` 打包，桌面后端与 React Native 原生核心复用同一份内容。当前启用 `system/base.md` 和 `agent/identity.md`，运行时按 `order` 拼接后写入 Responses API 顶层 `instructions`，并始终位于历史 Turn 与当前用户输入之前。

Agent Runtime 当前提供 `memory_search`、`time_now`、`calc_eval`、`skill_load` 和 `ask_for_input` 五个原生 Tool。Function Call 由本地 C++ Runtime 执行，Tool Call/Output 通过 `call_id` 配对；一个 Agent Turn 可以包含多个 Provider Turn。普通 Tool 只有在关联 Skill 被加载后才会暴露，`ask_for_input` 则通过暂停/继续协议在 Web 与 React Native 上获取用户选择或自定义输入。

发生 Tool 调用的成功 Turn 会把 Provider context items 与用户输入、最终回答一起写入 SQLite。后续请求和应用重启恢复会保持原始顺序回放完整 Tool 上下文，而日志写入继续由后台队列异步完成。

每个 Provider Turn 还会独立记录 `performance.time_cost` 下的毫秒级 `TTFT`、`TTLT`，以及 `performance.kv_cache` 下的缓存命中率。缓存命中率只根据 DeepSeek 最终响应的 usage 统计计算；性能数据不修改 Provider 原始 JSON，并随 Turn 写入 SQLite。旧日志或 Provider 未返回的指标保持为空，由 Web 端的显式开关控制是否以红色展示。
