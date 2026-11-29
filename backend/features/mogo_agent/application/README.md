# Runtime

Runtime 按以下职责拆分实现：

- `prompt assembler`：根据 manifest 和已加载 Skill 生成确定性 instructions；
- `conversation state`：已实现进程内完整 Turn 队列，按 50 Turn 与 500,000 token 双阈值进行 FIFO 截断；
- `skill registry`：发现和校验 Skill；
- `tool registry`：区分 native/regular Tool 并计算当前授权集合；
- `agent loop`：处理模型输出、Tool 调用和后续 Responses 请求；
- `provider port`：向 DeepSeek adapter 暴露稳定请求契约；
- `settings repository`：在应用私有目录的专用 JSON 中读取、保存和清空 API Key；模型请求只接收用户输入，由 service 内部加载凭据。

当前短期记忆只保存已实现的用户输入与模型完整文本输出。接入 Tool 后，必须扩展领域 item 模型以原子保存 tool call、tool output 和 reasoning 配对，不能把它们压缩成文本。

`createResponse` 返回模型响应时，同时附带本次实际提交给 Provider 的 `providerInput`。该字段来自完成 FIFO 截断后的 application 请求，只包含消息角色和内容，不包含 API Key 或 Authorization Header，供 Web 调试日志和 Native 契约诊断使用。平台层不得自行拼接历史消息来伪造该日志。

实现时不要把这些职责合并到单个大型 service 或 Hook 中。短期记忆不持久化，应用进程退出后自动清空。
