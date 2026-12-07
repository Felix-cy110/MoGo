# MoGo Agent Tools

本目录是 MoGo Agent Tool 定义的统一入口。所有可注册到 Agent Runtime 的 Tool 都必须在这里拥有独立目录，不允许把 Tool 定义散落到 Prompt、页面组件或 Provider 适配器中。

## 目录结构

```text
tools/
├── README.md                 当前目录结构与实现状态
├── native/                   无需加载 Skill 即可使用的原生 Tool
│   └── <tool-id>/
│       ├── tool.json         稳定 ID、Provider 名称和输入输出 Schema
│       └── TOOL.md           能力、边界与错误说明
└── regular/                  只有关联 Skill 加载后才暴露的普通 Tool
    └── <tool-id>/
        ├── tool.json
        └── TOOL.md
```

Skill 与普通 Tool 的多对多授权关系只维护在
`../registries/skill-tools.json`。C++ 应用层实现集中在
`../../application/src/tools`，构建期资源装载集中在
`../../infrastructure/tools`；三者分别负责契约、执行和装载，不互相混写职责。

## 当前状态

| Tool ID | 类型 | 状态 | 当前说明 |
| --- | --- | --- | --- |
| `memory_search` | 原生 | 占位 | 已注册并返回稳定的 `MEMORY_NOT_READY`，等待长期记忆模块接入，不会伪造结果。 |
| `time_now` | 原生 | 已实现 | 返回设备本地时间、UTC、时区偏移和 Unix 毫秒时间戳，不访问网络。 |
| `calc_eval` | 原生 | 已实现 | 使用受限解析器计算算术表达式，不使用 `eval`、Shell 或动态代码执行。 |
| `skill_load` | 原生 | 已实现 | 幂等加载 Skill Prompt，并只暴露注册表授权的普通 Tool。当前仓库尚无正式 Skill 和普通 Tool。 |
| `ask_for_input` | 原生 | 已实现 | 暂停当前 Agent Turn，通过 Web 或 React Native 模态框获取选项或自定义输入，再继续原 Turn。 |

普通 Tool 当前只有 `_template`，不会被构建或注册；`skill-tools.json` 当前没有正式绑定。

## 状态维护规则

- 新增、删除、重命名或改变 Tool 完成状态时，必须在同一次改动中更新上表。
- 每个正式 Tool 必须同时包含 `tool.json` 和 `TOOL.md`。
- Tool ID 使用小写 snake_case；Provider 名称由 `providerName` 单独声明。
- 原生 Tool 新增后必须接入 C++ Runtime 并补充单元测试。
- 普通 Tool 新增后必须至少绑定一个真实 Skill；未绑定 Tool 不得暴露给模型。
- `tool.json` 的输入 Schema 必须符合严格 Function Calling 约束：对象禁止额外字段，并将全部属性列入 `required`。
