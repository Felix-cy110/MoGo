# feat(agent-settings): 已保存 API Key 以固定圆点占位显示

## 原始问题

上一版把 API Key 改为输入后自动保存，但重新进入设置页时输入框为空，只显示「输入 DeepSeek API Key」或「输入新的 API Key 以替换」的占位文案。用户期望：若本机已保存过 Key，重新进入时该栏应像密码框一样显示一串黑点，表明已有 Key，且用户可直接输入新值覆盖。

## 根本原因

后端读取接口按安全设计只返回 `apiKeyConfigured` 布尔值，不返回已保存的 Key 内容，因此前端无法还原真实 Key 的圆点数量。这是展示层需求，不是功能缺陷。实现时需保证两点：圆点不能进入 `apiKey` 状态，否则会被自动保存逻辑当作真实 Key 写回；用户输入时圆点应被自然替换，而不是追加在圆点之后。

## 修复内容

- `fronted/features/mogo-agent/core/src/constants.js`：新增共享常量 `API_KEY_MASK`（固定长度圆点串），并从 core 入口导出。
- Web 设置页：`apiKeyConfigured && !apiKey` 时以 `API_KEY_MASK` 作为 placeholder，并加 `is-configured` 样式类把占位颜色设为主题文本色；用户一旦输入，placeholder 自然消失，输入值进入 `apiKey` 触发自动保存。
- 手机端设置页：同样的掩码占位策略，占位颜色用 `colors.text` 保证明暗主题下的黑点效果。
- 删除不再使用的 `mogoAgentApiKeyReplacePlaceholder` 中英文文案。
- 更新手机端测试：断言已配置时 placeholder 为掩码、输入后变为普通占位文案且自动保存正常。

圆点仅作为 placeholder 展示，不写入 `apiKey` 状态，因此不会被保存；固定长度不反映真实 Key 长度。

## 验证结果

- `npm run check`：37 项共享逻辑测试全部通过，Web 构建成功。
- `npm run check:mobile`：ESLint、TypeScript 类型检查通过，6 个测试套件共 74 项测试全部通过（含更新后的掩码占位测试）。
- 全局搜索确认已删除的文案键无残留引用。
