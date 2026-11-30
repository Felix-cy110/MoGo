# chore(agent-settings): 移除设置页 API Key 存储方式提示

## 原始问题

Web 端与手机端「设置」页的 API Key 输入区，在输入框下方展示一段说明：

> 明文保存在设备私有目录的专用 JSON 文件中，并已排除 Git 提交。

用户要求两端都删除这段文字。

## 根本原因

该提示属于产品/文案层面的展示内容，并非功能缺陷。原文案由 `mogo-agent` 共享 core 的中英文消息表提供，键为 `mogoAgentApiKeyHint`，被两端设置页分别渲染。删除时若只移除渲染节点而保留文案键，会留下无引用的共享资源；若只删文案键而保留渲染节点，则界面会显示缺失的 i18n key。因此必须同时清理共享文案、两端渲染点及手机端专属样式，才能在不破坏 i18n 完整性的前提下移除该提示。

## 修复内容

- `fronted/features/mogo-agent/core/src/messages.js`：删除中英文 `mogoAgentApiKeyHint` 文案键。
- `fronted/apps/web/src/features/settings/SettingsScreen.jsx`：删除渲染该提示的 `<p>` 节点。
- `fronted/apps/mobile/src/screens/SettingsScreen.jsx`：删除对应的 `<Label>` 节点及不再使用的 `apiKeyHint` 样式。

其余提示（如「API Key 已保存」）与保存按钮均保持不变。

## 验证结果

- `npm run check`：37 项共享逻辑测试全部通过，Web 构建成功。
- `npm run check:mobile`：ESLint、TypeScript 类型检查通过，6 个测试套件共 74 项测试全部通过。
- 全局搜索 `mogoAgentApiKeyHint` / `apiKeyHint` / 中英文提示文本，确认无残留引用。
