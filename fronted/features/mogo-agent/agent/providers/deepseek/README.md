# DeepSeek Provider

该适配器未来负责连接 DeepSeek 官方 Responses API。

## 固定边界

- 官方基础地址：`https://api.deepseek.com`
- 请求路径：`POST /responses`
- 模型：`deepseek-flash`，当前展示为 DeepSeek V4.1 Flash
- 凭证：用户手动输入，经平台 credential provider 注入
- 禁止使用 Chat Completions 作为回退

Provider 只处理请求/响应转换、SSE 事件归一化和供应商错误映射，不负责决定加载哪个 Skill，也不直接执行 Tool。

DeepSeek Flash 的延迟工具加载使用客户端 `tool_search`。本地 runtime 读取 Skill 和 Tool 注册信息，并以 `tool_search_output` 返回工具定义；DeepSeek 服务端不访问本地文件。
