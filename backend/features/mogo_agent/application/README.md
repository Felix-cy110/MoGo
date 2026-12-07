# Runtime

Runtime 按以下职责拆分实现：

- `prompt assembler`：根据 manifest 和已加载 Skill 生成确定性 instructions；
- `conversation state`：启动时从 SQLite 恢复唯一全局会话的最近成功 Turn，在进程内按 50 Turn 与 500,000 token 双阈值进行 FIFO 截断；
- `skill registry`：发现和校验 Skill；
- `tool registry`：区分 native/regular Tool 并计算当前授权集合；
- `agent loop`：处理模型输出、Tool 调用、用户补充输入和后续 Responses 请求；
- `provider port`：向 DeepSeek adapter 暴露稳定请求契约；
- `settings repository`：在应用私有目录的专用 JSON 中读取、保存和清空 API Key；模型请求只接收用户输入，由 service 内部加载凭据。

首批原生 Tool 为 `memory_search`、`time_now`、`calc_eval`、`skill_load` 和
`ask_for_input`。原生 Tool 始终向 Provider 暴露；普通 Tool 只有在
`skill_load` 成功加载关联 Skill 后才会进入后续原子 Provider 请求。Skill 加载会同时追加对应 Prompt，并在同一运行时内保持幂等。

一个 Agent Turn 可以包含多个原子 Provider Turn。模型返回 Function Call 后，runtime 在本地执行 Tool，通过 `call_id` 追加匹配的 `function_call_output`，再继续请求 Provider，直到得到最终文本或达到循环上限。`ask_for_input` 使用暂停/继续协议：暂停时不写入半成品 Turn，用户回答后继续原 Turn，不新建 Turn。

完整成功 Turn 会把用户输入、保持 Responses API 语义所需的 Provider context items 和最终模型文本作为一个原子单元写入 SQLite。后续 Turn 以及应用重启后的恢复都会按原顺序回放 Tool Call/Output 上下文；失败 Turn 不进入上下文。短期队列只允许按完整 Turn 从队首截断，Provider context 的大小也计入 token 预算。

`createResponse` 和 `createResponseStream` 返回有序的 `providerTurns`。每个元素保存一次 Provider 调用实际发送的原始 JSON Body 和实际收到的最终原始 JSON Body；Agent Loop 每发起一次模型调用就追加一个元素。API Key 和 Authorization Header 不属于 JSON Body，不得进入日志。平台层只展示这些原始值，不得自行重建或改写 Provider JSON。

Web 使用 `createResponseStream` 接收文本增量，完成后才将完整 Turn 写入短期记忆。流式请求失败、截断或中途断开时不得记录为已完成 Turn。`createResponse` 继续作为 Native 和非流式兼容入口。

实现时不要把这些职责合并到单个大型 service 或 Hook 中。完整 Agent Turn 只写入 SQLite 一次，写入通过后台队列执行，不得阻塞模型响应主链路；应用重启后由成功 Turn 重建短期队列。
