# Runtime

Runtime 将按以下职责拆分实现：

当前阶段只实现了 DeepSeek Responses provider 的单次请求与稳定错误映射。下面的会话、Skill 和 Tool 编排仍是后续目标。

- `prompt assembler`：根据 manifest 和已加载 Skill 生成确定性 instructions；
- `conversation state`：保存需要回放的 Responses input items；
- `skill registry`：发现和校验 Skill；
- `tool registry`：区分 native/regular Tool 并计算当前授权集合；
- `agent loop`：处理模型输出、Tool 调用和后续 Responses 请求；
- `provider port`：向 DeepSeek adapter 暴露稳定请求契约；
- `credential port`：按请求获取用户输入的 API Key，不持久化凭证。

实现时不要把这些职责合并到单个大型 service 或 Hook 中。
