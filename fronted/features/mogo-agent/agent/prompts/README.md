# Prompt 目录

基础 prompt 由 `manifest.json` 定义顺序，并在发起模型请求前拼接为 Responses API 的 `instructions`。

- `system/base.md`：系统级规则。
- `agent/identity.md`：MoGo Agent 对自身的认知。
- `user/context.md`：用户认知模板，真实数据由运行时按用户选择注入。

Skill prompt 不写入此 manifest，由 `loadSkill` 按需追加。
