# DeepSeek Provider

该适配器负责连接 DeepSeek 官方 Responses API。当前已实现非流式响应与短期会话回放，后续再在此基础上接入 prompt assembler 和工具调用。

## 固定边界

- 官方基础地址：`https://api.deepseek.com`
- 请求路径：`POST /responses`
- 模型：`deepseek-flash`，当前展示为 DeepSeek V4.1 Flash
- 凭证：用户手动输入，由 Agent settings repository 持久化后经 application service 注入
- 禁止使用 Chat Completions 作为回退
- Web 与 React Native 设置页通过同一 C++ service 读写应用私有目录中的专用 JSON；模型请求不携带 API Key，DeepSeek adapter 也不自行读写凭据文件

Provider 只处理请求/响应转换、SSE 事件归一化和供应商错误映射，不负责决定加载哪个 Skill，也不直接执行 Tool。

每次成功调用同时返回原始请求 JSON Body 和原始响应 JSON Body，供 application 按调用顺序组成 `providerTurns` 调试轨迹。轨迹不得包含 Authorization Header 或 API Key，也不得用解析后的消息或回答文本反向重建原始 JSON。

Application service 会把保留的历史 Turn 和当前用户输入整理为有序消息；Provider 只负责转换为 Responses API 的 `input` 数组，不在适配器内维护会话状态。

非流式请求允许 DeepSeek 通过空行保活并等待模型调度，因此 provider 的读取超时必须覆盖官方 10 分钟等待窗口。对于 `408`、`429`、`500`、`502`、`503` 和 `504`，provider 进行有限次数的短暂退避重试；鉴权、余额和请求格式错误不重试，并映射为稳定的业务错误码。

DeepSeek Flash 的延迟工具加载使用客户端 `tool_search`。本地 runtime 读取 Skill 和 Tool 注册信息，并以 `tool_search_output` 返回工具定义；DeepSeek 服务端不访问本地文件。
