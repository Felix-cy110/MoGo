# Native Tools

原生工具属于 Agent 运行时基础能力，可以由 Agent 自主调用，不要求先加载 Skill。这里只应放发现、加载和编排类工具，不应把所有业务能力标记为原生工具。

当前首个原生工具是 `loadSkill`。DeepSeek provider 会把延迟加载过程映射为 Responses API 的客户端 `tool_search` 流程。
