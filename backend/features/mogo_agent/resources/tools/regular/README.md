# Regular Tools

普通工具必须与至少一个 Skill 建立关联，只有关联 Skill 被加载后才可以提供给模型。

每个普通工具目录至少包含：

```text
<tool-id>/
├── tool.json
└── TOOL.md
```

授权关系统一维护在 `../../registries/skill-tools.json`。`_template` 目录不会被运行时注册。
