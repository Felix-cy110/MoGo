# skill_load

按稳定 Skill ID 加载技能、追加对应提示词，并根据 `registries/skill-tools.json` 暴露该 Skill 授权的普通工具。

未知 Skill 返回结构化错误；重复加载幂等；不暴露无关联普通工具。
