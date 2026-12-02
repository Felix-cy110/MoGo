# Runtime

Runtime 按以下职责拆分实现：

- `prompt assembler`：根据 manifest 和已加载 Skill 生成确定性 instructions；
- `conversation state`：启动时从 SQLite 恢复唯一全局会话的最近成功 Turn，在进程内按 50 Turn 与 500,000 token 双阈值进行 FIFO 截断；
- `skill registry`：发现和校验 Skill；
- `tool registry`：区分 native/regular Tool 并计算当前授权集合；
- `agent loop`：处理模型输出、Tool 调用和后续 Responses 请求；
- `provider port`：向 DeepSeek adapter 暴露稳定请求契约；
- `settings repository`：在应用私有目录的专用 JSON 中读取、保存和清空 API Key；模型请求只接收用户输入，由 service 内部加载凭据。

当前短期记忆只保存已实现的用户输入与模型完整文本输出。接入 Tool 后，必须扩展领域 item 模型以原子保存 tool call、tool output 和 reasoning 配对，不能把它们压缩成文本。

`createResponse` 返回模型响应时，同时附带有序的 `providerTurns`。每个元素保存一次 Provider 调用实际发送的原始 JSON Body 和实际收到的原始 JSON Body；当前最小闭环只有一个元素，后续 Agent Loop 每发起一次模型调用就继续追加。API Key 和 Authorization Header 不属于 JSON Body，不得进入该日志。平台层只展示这些原始值，不得自行重建或改写 Provider JSON。

Web 使用 `createResponseStream` 接收文本增量，完成后才将完整 Turn 写入短期记忆。流式请求失败、截断或中途断开时不得记录为已完成 Turn。`createResponse` 继续作为 Native 和非流式兼容入口。

实现时不要把这些职责合并到单个大型 service 或 Hook 中。短期队列不单独持久化；完整 Agent Turn 只写入 SQLite 一次，应用重启后由成功 Turn 重建队列。失败 Turn 和 Provider 原始日志不进入上下文。
