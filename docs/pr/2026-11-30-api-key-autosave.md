# feat(agent-settings): API Key 改为输入后自动保存

## 原始问题

设置页的 API Key 输入区仍需用户手动点击「保存 API Key」按钮，并在保存成功后显示「API Key 已保存，输入新值可替换」的状态提示。用户希望简化为：输入后自动保存，输入值以密码圆点保留在输入框中，不再显示状态提示和保存按钮。

## 根本原因

这是一项交互体验调整，并非功能缺陷。原实现采用显式提交模式（手动按钮 + 保存成功状态提示），操作步骤较多。改为自动保存模式后，需要在保留错误反馈的同时移除手动提交入口，并确保输入值不再被保存逻辑清空，才能在密码框中持续显示圆点。

## 修复内容

- `fronted/apps/web/src/features/settings/SettingsScreen.jsx`：删除「已保存」状态提示与保存按钮；新增 500ms 防抖自动保存，保存成功后不清空输入框；空值不触发保存，避免清空已配置 Key；保存失败通过弹窗提示。
- `fronted/apps/mobile/src/screens/SettingsScreen.jsx`：同步改为防抖自动保存，删除状态提示、保存按钮及相关样式和无用 import；输入值保留在 `secureTextEntry` 输入框中显示圆点。
- `fronted/features/mogo-agent/core/src/messages.js`：删除不再使用的 `mogoAgentApiKeyConfigured`、`mogoAgentApiKeySave`、`mogoAgentApiKeySaved` 中英文文案键。
- `fronted/apps/mobile/__tests__/screens.test.jsx`：更新设置页测试为自动保存行为，断言输入后经防抖自动调用 `saveSettings`、输入值保留、无保存按钮且无成功弹窗。

两端共享同一套 i18n 文案与防抖策略，保持 Web 与 React Native 行为一致。

## 验证结果

- `npm run check`：37 项共享逻辑测试全部通过，Web 构建成功。
- `npm run check:mobile`：ESLint、TypeScript 类型检查通过，6 个测试套件共 74 项测试全部通过（含更新后的自动保存测试）。
- 全局搜索确认已删除的三个文案键与保存按钮组件无残留引用。
