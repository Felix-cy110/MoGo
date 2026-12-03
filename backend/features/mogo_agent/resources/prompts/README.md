# Prompt 目录

基础 prompt 由 `manifest.json` 定义顺序，并在构建时打包为跨平台资源。运行时按 `order` 拼接启用层，并在发起模型请求前写入 Responses API 的 `instructions`。

- `system/base.md`：系统级规则。
- `agent/identity.md`：MoGo Agent 对自身的认知。
- `user/context.md`：用户认知模板，真实数据由运行时按用户选择注入；当前尚未启用，避免发送未渲染占位符。

当前启用 `system/base.md` 与 `agent/identity.md`，系统基础规则始终排在 Agent 自我认知之前。修改 Markdown 后重新执行 CMake 配置或构建即可更新内置提示词。

Skill prompt 不写入此 manifest，由 `loadSkill` 按需追加。
