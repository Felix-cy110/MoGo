# Skills

每个 Skill 使用 `skills/<skill-id>/` 独立目录，并至少包含：

```text
<skill-id>/
├── skill.json
└── SKILL.md
```

`skill.json` 保存稳定元数据，`SKILL.md` 保存按需加载的技能 prompt。普通 Tool 的授权关系只维护在 `../registries/skill-tools.json`，不要在 Skill 内复制映射。

`_template` 仅用于创建新 Skill，运行时扫描时必须忽略以下划线开头的目录。
