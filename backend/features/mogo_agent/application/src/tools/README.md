# Tool Application Runtime

本目录集中保存 MoGo Agent Tool 的平台无关执行逻辑，属于 application 层，不依赖 libhv、SQLite、DOM 或 React Native API。

## 当前文件

| 文件 | 职责 |
| --- | --- |
| `tool_runtime.cpp` | 计算当前可用 Tool、执行原生 Tool、维护已加载 Skill，并处理 `ask_for_input` 暂停结果。 |
| `safe_calculator.cpp` | 为 `calc_eval` 提供受限算术解析器。 |

Tool 的契约、分类和当前实现状态以 `../../../resources/tools/README.md` 为准；构建期 Tool/Skill 资源装载位于 `../../../infrastructure/tools`。新增 Tool 时不得把 Provider JSON 转换、平台 UI 或持久化逻辑放入本目录。
