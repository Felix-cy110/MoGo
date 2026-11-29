# Runtime

Runtime 将按以下职责拆分实现：

当前阶段只实现了 DeepSeek Responses provider 的单次请求与稳定错误映射。下面的会话、Skill 和 Tool 编排仍是后续目标。

- `prompt assembler`：根据 manifest 和已加载 Skill 生成确定性 instructions；
- `conversation state`：保存需要回放的 Responses input items；
- `skill registry`：发现和校验 Skill；
- `tool registry`：区分 native/regular Tool 并计算当前授权集合；
- `agent loop`：处理模型输出、Tool 调用和后续 Responses 请求；
- `provider port`：向 DeepSeek adapter 暴露稳定请求契约；
- `settings repository`：在应用私有目录的专用 JSON 中读取、保存和清空 API Key；模型请求只接收用户输入，由 service 内部加载凭据。

实现时不要把这些职责合并到单个大型 service 或 Hook 中。
