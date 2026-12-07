# DeepSeek Provider

该适配器负责连接 DeepSeek 官方 Responses API。当前同时支持完整响应和 SSE 流式响应，并在两种模式下复用短期记忆、Function Calling 与 Agent Tool Loop 契约。

## 固定边界

- 官方基础地址：`https://api.deepseek.com`
- 请求路径：`POST /responses`
- 模型：`deepseek-flash`，当前展示为 DeepSeek V4.1 Flash
- 凭证：用户手动输入，由 Agent settings repository 持久化后经 application service 注入
- 禁止使用 Chat Completions 作为回退
- Web 与 React Native 设置页通过同一 C++ service 读写应用私有目录中的专用 JSON；模型请求不携带 API Key，DeepSeek adapter 也不自行读写凭据文件

Provider 只处理请求/响应转换、SSE 事件归一化和供应商错误映射，不负责决定加载哪个 Skill，也不直接执行 Tool。

Application service 负责提供已经拼接完成的基础提示词。Provider 将其作为请求 JSON 的首个顶层字段 `instructions` 发送，再追加模型、历史与当前输入；Provider 不读取 Prompt Markdown，也不调整提示词层级顺序。

每次成功调用同时返回原始请求 JSON Body 和 Provider JSON 输出，供 application 按调用顺序组成 `providerTurns` 调试轨迹。流式响应日志只保留 `response.completed` 事件中的最终响应对象，不记录中间 SSE 事件或文本增量；如果流结束时没有完整响应对象，则按失败处理。轨迹不得包含 Authorization Header 或 API Key，也不得用最终回答文本反向重建 Provider 响应。

每个成功的 Provider Turn 使用单调时钟记录独立的性能数据。流式 TTFT 取首个非空文本增量，TTLT 取最后一个非空文本增量；只有最终完整响应文本时二者回退到完整响应可观察时间。非流式模式无法观察 token 边界，因此 TTFT 与 TTLT 相同。耗时放在 `performance.time_cost` 下；适配器还会根据最终响应的 `usage.input_tokens_details.cached_tokens / usage.input_tokens` 计算 `performance.kv_cache.cache_hit_rate`。Provider 未返回 usage 时缓存指标为空。所有本地性能数据都与原始请求、响应并列传递，不写入供应商 JSON。

流式模式只把 `response.output_text.delta` 作为用户可见文本增量；`response.completed` 提供最终完整响应。`response.incomplete`、`response.failed`、非法事件 JSON 和中途断线均按失败处理，不得将部分内容写入短期记忆。

Application service 会把保留的历史 Turn 和当前用户输入整理为有序消息；Provider 只负责转换为 Responses API 的 `input` 数组，不在适配器内维护连续对话状态。

非流式请求允许 DeepSeek 通过空行保活并等待模型调度，因此 provider 的读取超时必须覆盖官方 10 分钟等待窗口。对于 `408`、`429`、`500`、`502`、`503` 和 `504`，provider 进行有限次数的短暂退避重试；鉴权、余额和请求格式错误不重试，并映射为稳定的业务错误码。

`skill_load` 作为原生 Function Tool 始终暴露。模型调用后由本地 C++ Runtime 读取打包的 Skill、Prompt 和 Tool 注册关系；下一次原子 Provider 请求会追加已加载 Skill 的 Prompt，并只暴露该 Skill 授权的普通 Function Tools。当前实现不依赖 Provider 专有的 `tool_search` 或 `tool_search_output`，DeepSeek 服务端也不会访问本地文件。
