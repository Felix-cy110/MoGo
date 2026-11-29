# DeepSeek Provider

该适配器负责连接 DeepSeek 官方 Responses API。当前已实现一次用户输入对应一次非流式响应的最小请求闭环，后续再在此基础上接入 prompt assembler、会话回放和工具调用。

## 固定边界

- 官方基础地址：`https://api.deepseek.com`
- 请求路径：`POST /responses`
- 模型：`deepseek-flash`，当前展示为 DeepSeek V4.1 Flash
- 凭证：用户手动输入，由 Agent settings repository 持久化后经 application service 注入
- 禁止使用 Chat Completions 作为回退
- Web 与 React Native 设置页通过同一 C++ service 读写应用私有目录中的专用 JSON；模型请求不携带 API Key，DeepSeek adapter 也不自行读写凭据文件

Provider 只处理请求/响应转换、SSE 事件归一化和供应商错误映射，不负责决定加载哪个 Skill，也不直接执行 Tool。

DeepSeek Flash 的延迟工具加载使用客户端 `tool_search`。本地 runtime 读取 Skill 和 Tool 注册信息，并以 `tool_search_output` 返回工具定义；DeepSeek 服务端不访问本地文件。
