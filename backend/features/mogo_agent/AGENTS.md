# MoGo Agent 开发规范

## 作用范围

本文件适用于 `backend/features/mogo_agent` 及其所有子目录。

该目录承载 MoGo personal Agent 的跨平台核心，包括提示词、技能、工具目录、注册关系、模型提供方适配和运行时编排。Web 与 React Native 只负责平台 UI、用户输入和平台能力适配，不得复制这里的 Agent 规则。

## 当前技术基线

- 当前模型展示名称为 **DeepSeek V4.1 Flash**，官方 API 模型标识统一使用 `deepseek-flash`。
- 只允许连接 DeepSeek 官方 API，基础地址集中配置为 `https://api.deepseek.com`。
- 模型请求统一使用 Responses API，即 `POST /responses`；禁止新增 Chat Completions 调用或在业务层组装 `chat/completions` 请求。
- Responses API 不保存服务端状态，连续对话由本地运行时保存并在后续请求的 `input` 中完整回放。
- API Key 必须由用户手动填写，并只允许持久化到应用私有数据目录中的专用 Agent 凭据 JSON。Web 与 React Native 必须通过同一 C++ application service 读写该文件，不得在前端状态、`localStorage`、`AsyncStorage` 或 SQLite 中另存副本。
- 凭据 JSON 当前按用户明确要求采用明文存储。实现和界面必须说明静态明文风险，并使用仅所有者可读写权限、同目录临时文件和原子替换降低意外泄露或损坏风险。
- 真实凭据文件及临时文件必须被 Git 忽略；仓库只允许提交 `credentials.json.example`，且其中 `apiKey` 必须为空。API Key 不得硬编码、提交到 Git、写入提示词、日志、用户资料 JSON 或普通业务配置。

模型标识、官方地址和请求格式只能在 `config/provider.json` 与 provider adapter 中维护，不得散落在页面、Hook、prompt 或 tool 实现中。

## 目录职责

```text
mogo_agent/
├── domain/                       平台无关的 Agent 模型
├── application/
│   └── src/tools/                Tool 的平台无关执行逻辑
├── infrastructure/
│   ├── deepseek/                 Provider 适配
│   └── tools/                    Tool、Skill 与注册表的构建期装载
├── resources/
│   ├── config/                   模型、提供方配置和空凭据示例
│   ├── prompts/                  可查看、可修改、按清单拼接的提示词
│   ├── skills/                   按需加载的技能定义
│   ├── tools/
│   │   ├── README.md             Tool 目录与当前状态
│   │   ├── native/               Agent 可自主调用的原生/系统工具
│   │   └── regular/              必须由技能授权的普通工具
│   └── registries/               Skill 与普通 Tool 的多对多注册关系
└── CMakeLists.txt                 独立 Feature Target
```

- `resources/config` 只放非敏感配置和空值凭据示例。真实 API Key 或用户隐私数据不得出现在仓库配置文件中。
- `infrastructure/deepseek` 负责把稳定的 Agent 请求转换成具体 API 格式，不承载技能选择或业务决策。
- `application` 依赖稳定契约，不直接依赖 libhv、DOM、React Native、`localStorage`、`AsyncStorage` 或平台安全存储 API。
- 平台相关网络、安全确认和文件能力必须通过接口注入；凭据持久化由 application 定义仓库接口、JSON infrastructure 实现，平台入口只负责提供私有文件路径并完成组装。

## 提示词规范

- 所有长期提示词必须保存为独立 Markdown 文件，禁止把大段 prompt 硬编码在 JavaScript、JSX、C++ 或 JSON 字符串中。
- `prompts/manifest.json` 是基础提示词拼接顺序的唯一事实来源。运行时按 `order` 升序稳定拼接，不依赖文件系统遍历顺序。
- 基础提示词至少分为以下层级：
  - `system/base.md`：不可绕过的系统规则和安全边界；
  - `agent/identity.md`：Agent 对自身身份、职责和能力边界的认知；
  - `user/context.md`：Agent 对用户的认知模板，由运行时注入用户资料、偏好和记忆。
- 用户认知文件只能保存模板和字段说明，不能把真实用户资料提交进仓库。
- 技能提示词不进入基础 manifest。技能只有在被 `skill_load` 加载后才追加到当前运行时上下文。
- 拼接器必须是无平台依赖的纯逻辑，并保留清晰分隔符、来源 ID、版本和确定性顺序，方便调试与审计。
- 新增 prompt 时必须同时更新 manifest 和测试；删除或改名时必须检查所有 skill、tool 和 runtime 引用。
- Prompt 中不得出现 API Key、访问令牌、用户隐私原文或平台实现细节。

## 功能设计原话归档

- `PRODUCT_DESIGN.md` 按主题保存用户对 MoGo Agent 的功能设计原话，是实现和后续讨论的需求依据之一。
- 用户提出新的 MoGo Agent 功能设计或对既有设计作出澄清时，必须在同一次改动中更新该文件：使用简洁小标题，优先直接引用用户原话，不把助手的推测改写成用户要求。
- 新要求与旧要求存在表面冲突时，保留两段原话，并明确记录以较新要求为准的统一解释；不得静默删除旧设计记录。
- 临时调试指令、单次报错文本和纯讨论问题不作为功能设计收录，除非用户明确将其确认为产品规则。

## Skill 规范

- 每个技能使用独立目录：`skills/<skill-id>/`。
- 技能目录必须包含：
  - `skill.json`：稳定 ID、版本、名称、用途和入口 prompt；
  - `SKILL.md`：加载后提供给 Agent 的技能说明；
  - 可选的 `prompts/`、`references/` 和测试夹具。
- `skill-id` 使用小写 kebab-case，发布后不得因显示名称变化而修改。
- Skill 只描述完成某类任务需要的流程、约束和知识，不直接实现平台 IO。
- Skill 不得自行声明“任意工具可用”。普通工具授权只以 `registries/skill-tools.json` 为准。
- Skill 默认按需加载，避免把所有技能和工具一次性塞入上下文。

## Tool 分类与权限

### 原生工具

- 原生工具放在 `tools/native/<tool-id>/`，也称系统工具。
- 原生工具是 Agent 运行时的基础能力，可以由 Agent 自主调用，不要求先加载 Skill。
- 原生工具必须数量少、接口稳定，并且只负责 Agent 自身的发现、加载和编排能力。
- `memory_search`、`time_now`、`calc_eval`、`skill_load` 和 `ask_for_input` 是首批原生工具；原生工具始终向 Provider 暴露。
- 涉及删除数据、对外发送、权限变更或其他高风险副作用的能力不得仅因为放入 `native` 就绕过用户确认。

### 普通工具

- 普通工具放在 `tools/regular/<tool-id>/`。
- 每个普通工具必须在 `registries/skill-tools.json` 中至少关联一个 Skill；未关联工具不得注册到模型请求。
- Skill 与普通 Tool 是多对多关系：一个 Skill 可以使用多个 Tool，一个 Tool 也可以被多个 Skill 复用。
- 普通工具只有在至少一个关联 Skill 已加载时才能进入当前运行时的可用工具集合。
- Skill 卸载或运行时重建后，必须重新计算可用工具，不依赖残留状态。

### Tool 契约

- `resources/tools/README.md` 是 Tool 目录结构和当前实现状态的事实来源；新增、删除、重命名或改变 Tool 完成状态时必须同步更新。
- 每个工具目录必须包含 `tool.json` 和 `TOOL.md`。
- `tool.json` 必须提供稳定 `id`、`kind`、版本、描述、JSON Schema 输入和输出。
- Tool ID 使用小写 snake_case，并满足提供方的函数命名约束；`providerName` 是 Provider 函数名，当前内置 Tool 与稳定 ID 保持一致。
- 工具参数必须在执行前本地校验。模型生成的 JSON、工具输出和外部内容一律视为不可信输入。
- Tool 实现不得直接读取 API Key；只有 provider transport 可以接收模型凭证。
- 有副作用的普通工具必须声明风险等级、确认策略和幂等策略，不能只依赖 prompt 约束。

## Skill 与 Tool 注册关系

`registries/skill-tools.json` 是 Skill 与普通 Tool 授权关系的唯一事实来源，结构如下：

```json
{
  "version": 1,
  "bindings": [
    {
      "skillId": "example-skill",
      "toolIds": ["firstTool", "sharedTool"]
    }
  ]
}
```

- 禁止在 Skill prompt、页面组件或工具实现中维护第二份映射。
- 注册校验必须拒绝重复 Skill ID、重复 Tool ID、悬空引用和没有任何 Skill 关联的普通 Tool。
- 加载 Skill 时，只返回该 Skill 的 prompt 和映射到的普通工具定义；不要暴露整个工具目录。

## DeepSeek Responses API 适配

- DeepSeek provider 使用 `model: "deepseek-flash"`、`base_url: "https://api.deepseek.com"` 和 Responses API。
- 基础拼接提示词映射到 `instructions`；用户输入、历史消息、tool call 和 tool output 映射到 `input` items。
- 普通函数工具使用 Responses API 的 `function` tool 结构，函数字段位于工具对象顶层。
- `skill_load` 作为普通 Function Tool 始终暴露。加载成功后，运行时在下一次原子 Provider 请求中追加 Skill prompt，并只加入该 Skill 授权的普通 Function Tools。
- 当前不依赖 Provider 专有的 `tool_search` 事件；Skill 发现、授权与资源加载全部由本地 C++ Runtime 完成。
- Provider adapter 必须保留并回放 Responses API 返回的 tool call、tool output 和必要的 reasoning items，保证多轮工具调用契约完整。
- 业务层不得直接解析供应商原始 SSE 事件；流式事件应先转换为内部稳定事件。

## Runtime 规则

- 运行时的基本流程为：读取配置 -> 获取用户凭证 -> 拼接基础 prompt -> 构造 Responses input -> 调用 provider -> 处理工具调用 -> 继续请求 -> 输出最终结果。
- 短期记忆、已加载 Skill、可用 Tool 和 provider 原始历史必须分开建模，避免一个大对象承载全部职责。
- 同一运行时中加载 Skill 必须幂等，重复加载不重复拼接 prompt 或重复注册工具。
- Tool call 与对应 output 必须通过 `call_id` 严格配对；不得插入未配对记录。
- 所有模型错误统一转换为稳定错误码，UI 文案继续通过 i18n 展示，不直接把供应商英文错误当作主要提示。
- 不得静默回退到 Chat Completions、其他模型、模拟回答或未授权工具。

## 短期记忆与上下文截断

- MoGo Agent 不提供多 Session 管理，所有成功 Turn 永远属于唯一的全局连续会话。活跃上下文由进程内短期队列维护，但应用启动时必须从 SQLite 中按时间正序恢复最近的成功 Turn；不依赖 DeepSeek 保存服务端状态。
- 每次请求前，运行时把已保留的历史 Turn 按时间正序完整放在当前 Turn 前面，再追加当前用户输入。失败 Turn 只用于错误日志，不得恢复或写入模型上下文。
- 一个已完成 Turn 是不可拆分的原子单元，至少包含该轮用户输入和模型完整输出；发生工具调用时，还必须包含保持 Responses API 语义所需的 tool call、tool output、reasoning item 及其配对关系。
- 短期记忆使用 FIFO 队列，只允许从队首淘汰最旧的完整 Turn。禁止只截断某条消息、模型输出、tool call/output 对或一个 Turn 的中间部分。
- 短期队列在一轮完成后最多保存最近 50 个已完成 Turn；组装下一轮请求时必须为当前 Turn 预留一个轮次名额。因此构造第 51 个 Turn 的请求前，先丢弃第 1 个 Turn，只回放第 2 至第 50 个 Turn，再追加第 51 个 Turn 的当前用户输入；之后按相同规则滚动。
- 每次向模型发送请求前，必须估算最终组装上下文的 token 数。基础系统提示词、已加载 Skill、工具定义、保留的历史 Turn、当前用户输入及本次请求必须携带的 provider item 均计入预算。
- 上下文预算使用约 500,000 tokens（0.5M）的软上限。若预计最终请求达到或超过该上限，按 FIFO 持续删除最旧的完整 Turn，直到同时满足“少于 500,000 tokens”和“包含当前 Turn 在内不超过 50 个 Turn”。轮数限制与 token 限制采用先触发即截断的关系。
- 基础系统提示词、当前用户输入以及当前请求必需的工具协议不得作为 FIFO 历史被删除。若清空全部历史 Turn 后仍无法低于上下文预算，必须返回稳定的上下文过大错误，不得拆分当前输入或静默发送超预算请求。
- token 估算器必须封装为独立接口，便于后续替换为与模型一致的 tokenizer；缺少精确 tokenizer 时只能使用偏保守的估算，并预留安全余量，不能按字符数直接等同 token 数。
- 被 FIFO 淘汰的 Turn 不再进入后续模型请求，但不得因此删除 SQLite 中用于历史展示的 Turn。短期队列不建立独立快照；应用只持久化一次完整 Agent Turn，并使用其中的成功 Turn 恢复唯一会话。后续若增加长期记忆，必须建立独立模型、持久化策略和用户可控的清理机制，不得把长期记忆混入短期 FIFO。

## Turn 日志与日期筛选

- MoGo Agent 不建立多个 session、session 列表或切换能力，也不新增 `session_id`。产品语义上永远只有一个全局连续会话；日期不得作为上下文、短期记忆或工具状态的分区键。
- “天”只用于日志筛选。每个 Agent Turn 写入 UTC 创建时间和设备本地日期 `YYYY-MM-DD`，右侧日志按本地日期查询当天记录；跨日不会清空或截断短期记忆。
- 日志使用 SQLite 持久化。Agent Turn 是父记录，保存用户输入、最终输出、响应 ID、完成状态和错误码；一次 Agent Turn 产生的一个或多个 Provider Turn 作为有序子记录，保存实际发送给 Provider 的请求 JSON 和最终响应 JSON。
- Agent Turn 父记录同时是左侧历史消息和唯一会话的本地恢复来源；应用重启时只恢复最近的成功 Turn。Provider Turn 子记录仍只用于调试与审计，其原始 JSON 不得直接作为上下文回放。
- 日志写入必须异步执行。Agent 主链路只允许把日志草稿放入内存队列，不得等待 SQLite 事务；后台单写线程按入队顺序落盘，并在进程正常退出时排空队列。
- 按日期查询可以等待查询发起前已经入队的日志完成写入，以避免刚完成的 Turn 在右侧刷新时短暂缺失；该等待只能发生在日志查询链路，不能反向阻塞 Provider 响应或短期记忆更新。
- 流式 Provider 返回 `response.completed` 后应立即结束当前业务等待，并优先用内存中的最终 Provider JSON 更新右侧日志；SQLite 全量日志查询和左侧历史刷新只能在后台完成，不得延迟当前 Turn 的最终日志展示。
- 左侧 Turn Message 与右侧 Provider 日志复用同一份 Agent Turn 持久化数据，不得另建前端本地历史或重复存储。左侧查询不按日期分区，首次返回最新 5 个 Turn，之后使用基于单调递增 Turn ID 的 keyset 游标每次向前读取 5 个；禁止使用 offset 分页。
- 左侧历史游标只表示“早于哪个已持久化 Turn”，不属于 Agent 状态，也不构成 session。Provider 原始 JSON 不进入左侧分页响应，避免历史消息查询携带无关的大体积日志。
- Web 端展示 Provider 原始请求和最终响应 JSON 时，不得修改持久化内容；字符串类型的顶层 `instructions` 字段和数组类型的顶层 `tools` 字段均应保持原字段顺序、默认收起并支持独立展开、收起。`instructions` 展开后按原始换行展示提示词正文，`tools` 展开后按格式化数组元素展示；只有可交互的 `instructions`、`tools` 字段名和折叠图标使用绿色。
- 后台日志写入失败不得把已经成功的模型响应改成失败。查询日志时应暴露存储错误，前端保留重试入口；Provider 原始错误也不得被日志写入错误覆盖。

## Provider Turn 性能数据

- 性能数据属于单个原子 `ProviderTurn`，独立于 Provider 原始请求和响应 JSON；禁止向 `requestJson` 或 `responseJson` 注入本地埋点字段。
- 对外统一将耗时序列化为 `performance.time_cost.TTFT` 和 `performance.time_cost.TTLT`，单位均为毫秒；KV Cache 指标序列化为 `performance.kv_cache.cache_hit_rate`，采用 `0.0` 至 `1.0` 的比例值。
- `cache_hit_rate` 只能根据 Provider 最终响应中的 `usage.input_tokens_details.cached_tokens / usage.input_tokens` 计算。Provider 未返回统计、输入 token 为零或数据非法时使用 `kv_cache: null`，不得推测命中情况。
- 旧日志或完全无法采集性能数据的记录使用 `performance: null`；只有部分指标可用时保留 `performance` 对象，并将缺失的子对象序列化为 `null`，不得用 `0` 伪造缺失数据。
- TTFT 从一次 application 层 Provider 调用开始计时，到首个非空 `response.output_text.delta` 可观察时结束；TTLT 使用同一起点，到最后一个非空文本增量可观察时结束。
- 流式响应没有文本 delta、仅能从最终完整响应取得文本时，TTFT 与 TTLT 都回退为完整响应可观察时间。非流式响应无法观察 token 边界，两个指标都使用完整响应可解析的客户端时间。
- 计时必须使用单调时钟，避免设备系统时间调整产生负数；需要满足 `TTFT >= 0` 且 `TTLT >= TTFT`。内部重试属于同一次 Provider Turn，计时包含重试和退避带来的总等待时间。
- Web 日志默认不展示性能数据。用户开启“显示性能数据”后，才在对应 Provider Turn 中以红色 JSON 展示；该开关只控制显示，不改变采集和持久化。

## 安全与隐私

- API Key 仅用于调用用户选择的官方模型端点，不得传给普通工具、Skill 文件、日志系统或前端模型请求参数。
- 设置读取接口必须禁止缓存且只能返回“是否已配置”，不得把完整 API Key 序列化给 Web 或 React Native；模型请求由后端服务内部读取凭据，前端不得在每次 prompt 请求中重复传输 API Key。
- Prompt、Tool 参数和 Tool 输出在日志中默认脱敏；调试模式也不得输出完整凭证。
- 用户资料与长期记忆属于本地敏感数据，注入 prompt 前必须经过明确的数据选择层，不能默认把所有本地数据发送给模型。
- 普通 Tool 获得的是最小必要参数，不得直接读取整个用户数据目录。
- 所有网络目标必须由平台 allowlist 控制；新增第三方服务需要单独设计和用户确认。

## 测试要求

- 校验所有 JSON 可解析、ID 唯一、路径存在、manifest 顺序确定。
- 校验每个普通 Tool 至少关联一个 Skill，所有映射都能解析到真实目录。
- 校验 `skill_load` 重复加载幂等、未知 Skill 返回结构化错误、未授权 Tool 不会暴露。
- 使用固定 fixture 测试 Responses request、tool call/output 配对和流式事件归一化，不在单元测试中调用真实模型。
- 校验 prompt 拼接结果不包含 API Key 或未选择的用户隐私字段。
- 共享 runtime 变更必须同时验证 Web 和 React Native 的适配契约。

## 代码质量

- 优先复用项目已有 core、React Hook、错误模型和 i18n 能力。
- Agent 助手输出按 Markdown 文本跨端传递；Web 使用 `react-markdown` 与 `remark-gfm` 渲染，React Native 使用原生 Markdown 组件渲染，平台组件不得进入共享业务层。用户输入保持纯文本展示，Web 不启用原始 HTML 解析。
- 保持 prompt、registry、provider、runtime 和平台 adapter 解耦，不创建包含数百行多职责逻辑的文件。
- 只添加解释设计原因和关键约束的注释，不复述代码行为。
- 新增依赖前先确认是否能用标准 API 或现有依赖完成，避免扩大手机端包体。
- 提交和 PR 继续遵循仓库根目录 `AGENTS.md` 的 Conventional Commits 与中文 PR 规范。
