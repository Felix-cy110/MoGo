# Native Tools

原生工具属于 Agent 运行时基础能力，可以由 Agent 自主调用，不要求先加载 Skill。

首批原生工具为 `memory_search`、`time_now`、`calc_eval`、`skill_load` 和 `ask_for_input`。其中 `skill_load` 负责按需追加 Skill prompt 和普通工具；`ask_for_input` 使用暂停/继续协议获取用户选择或自定义输入。

完整目录结构、实现状态和维护规则见上级 [`README.md`](../README.md)。
