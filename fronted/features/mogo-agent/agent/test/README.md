# Tests

后续测试至少覆盖：

- prompt manifest 的路径、顺序和拼接结果；
- Skill、Tool 和多对多映射完整性；
- `loadSkill` 幂等和未知 Skill 错误；
- 普通 Tool 未授权时不可见；
- Responses tool call/output 配对和流式事件归一化；
- API Key 与未授权用户资料不会进入 prompt、日志或 fixture。
