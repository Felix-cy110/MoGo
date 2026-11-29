# loadSkill

按稳定 Skill ID 加载一个或多个技能，并从 `registries/skill-tools.json` 解析这些技能可以使用的普通工具。

## 约束

- 未知 Skill 返回结构化错误，不进行模糊猜测。
- 重复加载同一 Skill 必须幂等。
- 只返回已加载 Skill 直接关联的普通工具。
- 不读取 API Key，不执行业务 Tool，也不绕过工具确认策略。
- DeepSeek Flash 下由 provider adapter 使用客户端 `tool_search` / `tool_search_output` 完成工具定义的延迟加载。
