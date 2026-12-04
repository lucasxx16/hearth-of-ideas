# Requirements Document

## Introduction

《思想壁炉》（The Hearth of Ideas，Kiroween 2026 项目 #22）第一版 Web 原型。产品是一间可探索的像素魔法小屋，后台研究智能体（Deeplurk™）的真实事件驱动五个角色演出，用户无需输入指令，因此界面不采用聊天框形态。原型包含壁炉主客厅与小肥龙树洞档案室两个场景、番茄钟联动的静默缓冲、FIFO 演出队列、来源可追溯的档案与详情抽屉，所有 UI 文案支持中文与英文切换。

本轮必须端到端跑通的一幕（纵向切片）：用户专注期间收到一条拒稿事件 → 事件存档并静默缓冲，仅烟囱冒微弱金色火星，不打扰用户 → 用户刷新页面 → 进入休息 → 演出队列按 FIFO 仅播放该事件一次 → 大葱企鹅把手稿扔进壁炉烧掉 → 档案室中仍能查到原文与拒稿理由。

真实性原则：
- 事件数据来源分为 LIVE（实时后端）、REPLAY（真实历史快照）、TEST（测试样例）三类，界面上始终可区分。
- 企划书提到"内置 4 条真实 Deeplurk™ 示例事件"，但工作区内并未提供这些数据，因此本轮内置样例一律标记为 TEST。用户提供真实历史数据后才可标记为 REPLAY。
- 前端不编造研究结论、授权信息或审稿理由。空结果、被拦截、状态未知各有独立事件类型，不得显示为失败或拒稿。
- 本轮原型只展示事件中携带的授权审计结果，不在前端调用 GitHub API，也不推断授权。授权判定的依据（GitHub API 或仓库 LICENSE 文件）由后端在事件中注明。

素材状态：`handoff-assets/` 目前只有一个未同步完成的文件 `.Hearth22-Kiro-asset-starter-20261119.zip.byuwhjb4`，不可使用。本轮通过素材清单定义挂载位，缺失素材以带明确标注的占位渲染显示，不生成、替换或冒充缺失的美术素材。素材到位后放入 `public/assets/` 并登记到素材清单即可生效。契约小恶魔本轮使用占位。

技术栈：React 18 + TypeScript + Vite + TailwindCSS + Framer Motion。模块划分：`engine/`（状态机、队列、缓冲、适配器）、`components/scene/`（双场景与角色）、`components/hud/`（番茄钟、Dock、抽屉、日志）。

本轮不包含：桌宠与 Tauri 封装、浏览器扩展、部署。视觉细节与转场效果由实现者自行设计。

## Glossary

- **Hearth_App**：思想壁炉 Web 原型应用整体。
- **Main_Hearth_Room**：壁炉主客厅场景，包含中央壁炉、左侧雨夜窗户与书桌、右侧书架、顶部烟囱。
- **Archive_Room**：小肥龙树洞档案室场景。
- **Scene_Manager**：负责两个场景之间切换与转场的模块。
- **Asset_Manifest**：素材清单，登记每个素材挂载位的标识、预期文件路径（位于 `public/assets/` 下）与用途。
- **Asset_Slot**：素材清单中的单个挂载位，例如某角色某状态的立绘或某场景的背景层。
- **Placeholder**：素材缺失时在 Asset_Slot 位置渲染的占位图形，带有可见的"占位 / Placeholder"标注与挂载位标识。
- **I18n_Module**：管理中文（zh-CN）与英文（en）界面文案的模块。
- **AgentEvent**：后端或样例推送的单条事件，字段见企划书 3.2 节及本文档 Requirement 4 的扩展。
- **ResearchArtifact**：AgentEvent 中携带的研究成果记录，包含 run_id、candidate_id、title、summary、source_url、license_spdx、license_source、compliance_note、verdict、verdict_reason、timestamp、is_replay 等字段。
- **EventType**：事件类型，取值为：`research.started`、`research.progress`、`research.completed`、`research.failed`、`research.empty`、`research.blocked`、`research.unknown`、`review.started`、`review.accepted`、`review.rejected`、`review.revision_requested`、`review.blocked`、`compliance.warning`、`compliance.clear`、`compliance.unknown`、`system.disconnected`。
- **Data_Source**：事件来源标签，取值为 `live`、`replay`、`test`，界面上显示为 `LIVE`、`REPLAY`、`TEST`。
- **Event_Parser**：把原始 JSON 解析并校验为 AgentEvent 的模块。
- **Event_Printer**：把 AgentEvent 序列化回 JSON 的模块。
- **Live_Adapter**：通过 EventSource（SSE）订阅 `https://bluefatfish.co.uk/api/events/stream` 的适配器。
- **Replay_Adapter**：读取 Replay_Snapshot 并按顺序发出事件的适配器。
- **Replay_Snapshot**：真实历史快照数据集，为放置在工作区 `public/replay/snapshot.json` 的 JSON 文件，内容是 AgentEvent 原始对象数组。本轮工作区不提供该文件。
- **Test_Adapter**：读取内置测试样例并按顺序发出事件的适配器。
- **Test_Scenario**：Test_Adapter 内置的可选回放场景，包括"全部示例 / All samples"与"专注期拒稿 / Focus rejection"。
- **Event_Ingest**：接收所有适配器事件、按 event_id 去重并分发到档案与缓冲/队列的入口模块。
- **Director_Queue**：FIFO 动画演出队列，按顺序逐条播放事件演出，每条演出有最短时长；尚未完成演出的事件及其顺序持久化到 Local_Persistence，事件在演出完成后才从队列移除。
- **Playable_State**：Director_Queue 可以开始新演出的状态，需同时满足：当前场景为 Main_Hearth_Room；且不处于"Pomodoro_Timer 为 Focus 模式且 Focus_Quiet_Toggle 开启"的状态。
- **Pending_Batch**：专注期间静默缓冲尚未演出事件的缓冲池。
- **Played_Ledger**：已完成演出事件的 event_id 记录，用于保证每条事件只演出一次。
- **Archive_Store**：保存全部已接收事件的档案存储，以 Archive_Record 为单位，包括被拒稿件。
- **Archive_Record**：Archive_Store 中按 event_id 保存的单条记录，包含该 AgentEvent 的全部字段（含其 ResearchArtifact）、Data_Source 与接收序号。Archive_Record 写入后不再修改。
- **Artifact_Key**：ResearchArtifact 的 run_id 与 candidate_id 的组合，用于把同一份研究成果在不同事件中的记录归为一组。
- **Archive_Scroll**：Archive_Room 中为每个 Artifact_Key 显示的一个卷轴条目，展示该 Artifact_Key 下接收序号最大（最近接收）的 Archive_Record 中的 ResearchArtifact。
- **Local_Persistence**：浏览器本地持久化存储，用于在页面刷新后恢复 Archive_Store、Pending_Batch、Director_Queue、Played_Ledger、Pomodoro_Timer、Focus_Quiet_Toggle、界面语言与 Event_Log 系统条目。
- **Pomodoro_Timer**：番茄钟，模式为 Focus（专注 25 分钟）、Short_Break（休息 5 分钟）、Long_Break（休息 15 分钟）、Idle（自由观察）。
- **Pomodoro_HUD**：右侧羊皮纸风格番茄钟面板。
- **Focus_Quiet_Toggle**：开关"专注时先收好成果（不打扰你，休息时再播送动态）"，默认开启。
- **Release_Phase**：Pomodoro_Timer 处于 Short_Break、Long_Break 或 Idle 模式的阶段。
- **Chimney_Spark**：烟囱顶部的微弱金色火星提示，表示 Pending_Batch 中有未演出事件。
- **Character_State_Machine**：根据当前演出事件与连接状态决定五个角色状态的状态机。
- **Fish_Agent**：小肥鱼，Deeplurk™ 研究智能体角色。
- **Penguin_Agent**：大葱企鹅，审稿角色。
- **Fox_Guard**：小z狐，离线与断线守卫角色。
- **Imp_Auditor**：契约小恶魔，授权合规审计角色，本轮使用 Placeholder。
- **Dragon_Archivist**：小肥龙，档案管理员角色。
- **Burn_Effect**：被拒稿件扔进壁炉燃烧的火花粒子视觉效果，只是视觉表现，不删除数据。
- **License_Source**：授权信息的依据来源，取值为 `github_api`（GitHub API 返回）、`license_file`（仓库 LICENSE 文件）、`none`（确认仓库无 LICENSE 文件）、`unknown`（未能确定）。
- **License_Badge**：Provenance_Drawer 中根据 license_spdx 与 license_source 组合显示的授权状态标签。
- **Provenance_Drawer**：半透明羊皮纸详情抽屉，展示 ResearchArtifact 的完整来源信息。
- **Dock**：底部极简栏，包含专注计时、研究档案、小屋记事、回放事件四个入口。
- **Event_Log**：小屋记事，按时间列出日志条目的面板。条目分为事件条目（每条已接收事件一条）与系统条目（"无法解析"、持久化失败、回放结果摘要）。
- **Status_Notice**：顶部状态栏内的一行静态文字提示，不弹出覆盖层、不播放声音、不遮挡主场景。
- **Connection_Mode**：顶部连接模式，取值为 LIVE、REPLAY、TEST。

## Requirements

### Requirement 1: 可探索的双场景小屋

**User Story:** 作为用户，我想在像素小屋的主客厅和档案室之间自由探索，以便像观察一间有人居住的房间一样查看智能体的工作，而不是面对聊天框。

#### Acceptance Criteria

1. WHEN Hearth_App 完成首次加载或页面刷新，THE Hearth_App SHALL 以 Main_Hearth_Room 作为当前场景渲染，场景包含 4 个可视区域：中央壁炉、左侧雨夜窗户与书桌、右侧书架、顶部烟囱；即使刷新前用户位于 Archive_Room，刷新后也显示 Main_Hearth_Room。
2. THE Hearth_App SHALL 只通过以下交互入口接受用户操作：场景内可点击元素、Pomodoro_HUD、Provenance_Drawer、Event_Log、连接面板、顶部 Connection_Mode 与语言切换控件、Dock；界面中 SHALL 不出现任何可输入自由文本的对话框、聊天输入框或指令输入框。
3. WHILE 当前场景为 Main_Hearth_Room 且 Scene_Manager 未在转场，WHEN 用户点击 Main_Hearth_Room 左上角的"ARCHIVE · 真实历史档案"入口或 Dock 中的"研究档案"按钮，THE Scene_Manager SHALL 播放一次转场动画并切换到 Archive_Room，转场从点击开始到 Archive_Room 可交互结束的总时长不超过 1000 毫秒。
4. WHILE 当前场景为 Archive_Room 且 Scene_Manager 未在转场，WHEN 用户点击 Archive_Room 中的返回入口，THE Scene_Manager SHALL 播放一次转场动画并切换回 Main_Hearth_Room，转场从点击开始到 Main_Hearth_Room 可交互结束的总时长不超过 1000 毫秒。
5. WHILE Scene_Manager 正在执行转场，THE Scene_Manager SHALL 忽略所有新的场景切换请求，被忽略的请求不排队、转场结束后也不补执行，转场结束时当前场景等于该次转场的目标场景。
6. IF 用户请求切换到的目标场景就是当前场景（例如在 Archive_Room 中点击 Dock 的"研究档案"按钮），THEN THE Scene_Manager SHALL 不播放转场动画，并保持当前场景不变。
7. WHILE 当前场景为 Main_Hearth_Room，THE Main_Hearth_Room SHALL 持续播放壁炉火光、暖光粒子、窗外雨夜三种循环效果，效果在用户不操作时也不停止，且不受 Pomodoro_Timer 模式或 Director_Queue 状态影响。
8. IF 某个场景背景或场景效果对应的 Asset_Slot 在 Asset_Manifest 中登记的文件缺失或加载失败，THEN THE Hearth_App SHALL 在该 Asset_Slot 位置渲染 Placeholder，标出可见的"占位 / Placeholder"字样与该挂载位标识，同时保持场景其余部分与场景切换功能可用。
9. WHILE 当前场景为 Archive_Room，THE Director_Queue SHALL 按 Requirement 9.10 不启动下一条演出；切换场景时已在播放的演出继续播放到结束，尚未播放的事件按原 FIFO 顺序留在 Director_Queue 中，不丢弃、不重排，也不记入 Played_Ledger。
10. WHEN Scene_Manager 完成从 Archive_Room 到 Main_Hearth_Room 的转场，且 Hearth_App 处于 Playable_State 且 Director_Queue 中有尚未演出的事件，THE Director_Queue SHALL 在 1000 毫秒内开始播放排在最前的那条事件演出。

### Requirement 2: 素材挂载位与占位

**User Story:** 作为开发者，我想通过素材清单登记每个立绘和场景图层的挂载位，以便素材到位后直接放入 `public/assets/` 即可替换，同时缺失素材时不会被冒充。

#### Acceptance Criteria

1. THE Asset_Manifest SHALL 为 Main_Hearth_Room 与 Archive_Room 的每个背景图层各登记恰好一个 Asset_Slot，并为 Fish_Agent、Penguin_Agent、Fox_Guard、Imp_Auditor、Dragon_Archivist 在 Character_State_Machine 定义的每个角色状态下的立绘各登记恰好一个 Asset_Slot；每个 Asset_Slot 包含在 Asset_Manifest 内唯一的标识、以 `public/assets/` 开头的预期文件路径与用途说明三项。
2. WHEN 某 Asset_Slot 进入渲染（页面加载、场景切换或角色状态变化）且其登记路径上的文件在 10 秒内加载成功，THE Hearth_App SHALL 在该挂载位渲染该文件，且该挂载位不显示 Placeholder 标注。
3. IF 某 Asset_Slot 登记路径上的文件不存在、加载失败或 10 秒内未完成加载，THEN THE Hearth_App SHALL 在该挂载位渲染占据相同位置和尺寸的 Placeholder，显示"占位 / Placeholder"字样与该 Asset_Slot 的标识，其余挂载位的渲染以及场景切换、番茄钟、Dock 等界面功能照常运行。
4. THE Hearth_App SHALL 只使用某 Asset_Slot 自身登记路径上的文件作为该挂载位的角色立绘或场景素材，不生成或程序化绘制模仿美术风格的替代图像，也不用其他 Asset_Slot 的文件（包括同一角色其他状态的立绘）代替缺失素材。
5. IF Imp_Auditor 某角色状态对应 Asset_Slot 的登记路径上不存在文件，THEN THE Hearth_App SHALL 在该状态下以 Placeholder 渲染 Imp_Auditor；该文件存在且加载成功时按 Requirement 2.2 渲染该文件。
6. WHEN Hearth_App 为角色立绘的 Asset_Slot 渲染 Placeholder，THE Hearth_App SHALL 在 Placeholder 上以 I18n_Module 当前语言显示该角色名称与当前角色状态名称，并在 Character_State_Machine 切换该角色状态后 1 秒内更新为新状态名称。
7. WHEN Hearth_App 为场景背景图层的 Asset_Slot 渲染 Placeholder，THE Hearth_App SHALL 在 Placeholder 上以 I18n_Module 当前语言显示所属场景名称（Main_Hearth_Room 或 Archive_Room）与图层名称。
8. IF Asset_Manifest 中某 Asset_Slot 的标识与另一 Asset_Slot 重复，或其预期文件路径不以 `public/assets/` 开头，THEN THE Hearth_App SHALL 把该 Asset_Slot 视为素材缺失并渲染 Placeholder，同时在浏览器开发者控制台输出一条警告，指明该 Asset_Slot 的标识与问题类型（标识重复或路径无效）。
9. WHEN 开发者把素材文件放到某 Asset_Slot 的登记路径并刷新页面，THE Hearth_App SHALL 在该挂载位渲染该文件替代 Placeholder，除放置文件外无需修改任何源代码或 Asset_Manifest 条目。

### Requirement 3: 中英文切换

**User Story:** 作为用户，我想在中文和英文之间切换界面语言，以便不同语言的评审都能看懂小屋。

#### Acceptance Criteria

1. THE I18n_Module SHALL 为 Hearth_App 中全部界面文案提供 zh-CN 与 en 两种语言版本，范围包括场景入口、Pomodoro_HUD（含模式名称与 Focus_Quiet_Toggle 文案）、Dock 四个入口、Provenance_Drawer 的字段标签、Event_Log 的列标题与事件类型显示名、Connection_Mode 与 Data_Source 标签、连接面板、Placeholder 标注、Status_Notice、空状态与错误提示文案以及角色状态气泡。
2. THE Hearth_App SHALL 在 Main_Hearth_Room 与 Archive_Room 中都显示语言切换控件，该控件始终可见、不被抽屉、面板或演出遮挡，并标明当前语言（zh-CN 或 en）。
3. WHEN 用户通过语言切换控件选择另一种语言，THE I18n_Module SHALL 在 500 毫秒内、不刷新页面地把当前已渲染的全部界面文案切换为所选语言，此后新出现的文案也使用所选语言。
4. WHEN 界面语言切换，THE Hearth_App SHALL 保持当前场景、Pomodoro_Timer 的模式与剩余时间、Director_Queue 中正在播放的演出及其进度、Pending_Batch 与 Played_Ledger 内容以及 Provenance_Drawer 的打开状态不变，并且不重新播放任何已演出事件。
5. WHEN 用户选择语言，THE I18n_Module SHALL 把所选语言写入 Local_Persistence，并在页面重新加载时于首屏渲染前读取该值、以该语言显示界面。
6. IF Local_Persistence 中没有已保存的语言、保存的值不是 zh-CN 或 en，或 Local_Persistence 不可用，THEN THE I18n_Module SHALL 按浏览器首选语言决定界面语言（语言代码以 "zh" 开头时使用 zh-CN，否则使用 en），Hearth_App 照常加载且不显示错误提示。
7. THE I18n_Module SHALL 原样显示 ResearchArtifact 与 AgentEvent 中的事件原文，包括 title、summary、verdict_reason、compliance_note、source_url、license_spdx、run_id、candidate_id 与 event_id，在任何语言下都不翻译或改写，只有这些字段的标签随界面语言切换。
8. IF 某个文案键在当前语言中缺失，THEN THE I18n_Module SHALL 显示另一种语言中该键的文案，并在开发控制台输出缺失的键名与语言，同一键名在一次页面会话内只输出一次。
9. IF 某个文案键在 zh-CN 与 en 中都缺失，THEN THE I18n_Module SHALL 在该位置显示键名本身，并在开发控制台输出该键名，页面其余部分继续正常渲染。

### Requirement 4: 事件契约解析与序列化

**User Story:** 作为开发者，我想用统一且包含诚实状态的事件契约解析后端与样例数据，以便遇到空结果、被拦截或未知状态时不必硬塞进失败或拒稿。

#### Acceptance Criteria

1. THE Event_Parser SHALL 接受 Glossary 中 EventType 列出的全部 16 种事件类型字符串（区分大小写的完全匹配），并把每种类型原样保留在解析结果的 type 字段中，不映射或合并为其他类型（例如 `research.empty`、`research.blocked`、`research.unknown` 不被转换为 `research.failed` 或 `review.rejected`）。
2. WHEN 收到同时满足以下条件的 JSON 事件：event_id 为长度 1 至 128 字符的字符串；type 属于 EventType；timestamp 为带时区的 ISO 8601 日期时间字符串；message 缺省或为长度不超过 2000 字符的字符串；artifact 缺省或为满足 Requirement 4.8 的对象，THE Event_Parser SHALL 解析出字段值与输入 JSON 对应字段值一致的 AgentEvent 对象。
3. THE Event_Parser SHALL 接受 ResearchArtifact.verdict 取值 `accepted`、`rejected`、`revision_requested`、`blocked`、`pending`、`empty`、`unknown`（区分大小写的完全匹配），并原样保留该取值，不把 `empty`、`blocked`、`pending` 或 `unknown` 转换为 `rejected`。
4. THE Event_Parser SHALL 接受 ResearchArtifact 的可选字段 `license_source`，取值为 License_Source 定义的 `github_api`、`license_file`、`none`、`unknown` 四种之一（区分大小写的完全匹配）。
5. IF 收到的原始数据不是合法 JSON 对象，或缺少 event_id、type 或 timestamp，或任一字段不满足 Requirement 4.2 规定的类型与长度，或 type 不属于 EventType，THEN THE Event_Parser SHALL 返回包含出错字段名（JSON 本身非法时注明整体格式错误）与原因的描述性错误，在 Event_Log 中新增一条记录原始数据前 2000 个字符与接收时间的"无法解析"系统条目，不把该数据写入 Archive_Store、Pending_Batch 或 Director_Queue，并照常解析后续事件。
6. THE Event_Printer SHALL 把 AgentEvent 对象序列化为满足 Requirement 4.2 与 Requirement 4.8 全部约束的 JSON，值为缺省的可选字段（message、artifact、license_spdx、compliance_note、license_source）在输出中省略，不输出为空字符串或默认值。
7. FOR ALL 合法的 AgentEvent 对象，经 Event_Printer 序列化后再由 Event_Parser 解析 SHALL 得到与原对象等价的 AgentEvent（往返属性）；"等价"指所有必填字段值完全相等，原对象中存在的可选字段在结果中存在且值相等，原对象中缺省的可选字段在结果中仍为缺省。
8. IF AgentEvent 携带 artifact，且 artifact 缺少 run_id、candidate_id、title、summary、source_url、verdict、verdict_reason、timestamp、is_replay 中任一字段，或 run_id、candidate_id、title、summary、source_url、verdict_reason、timestamp 中任一字段不是字符串（source_url 允许为空字符串），或 is_replay 不是布尔值，或 verdict 不属于 Requirement 4.3 的取值，或 license_source 存在但不属于 Requirement 4.4 的取值，THEN THE Event_Parser SHALL 按 Requirement 4.5 的方式返回包含 artifact 内出错字段名与原因的错误并记录"无法解析"系统条目，不生成部分填充的 AgentEvent。
9. IF 合法事件的 artifact 未提供 license_spdx、compliance_note 或 license_source，THEN THE Event_Parser SHALL 把该字段保持为缺省，不填入推断值或默认授权值。
10. WHEN 收到的 JSON 事件或 artifact 中含有契约未定义的额外字段，THE Event_Parser SHALL 忽略这些字段，仍按 Requirement 4.2 解析出 AgentEvent，且不返回错误。

### Requirement 5: 数据来源分离与标注

**User Story:** 作为评审，我想一眼分辨每条记录来自实时后端、真实历史快照还是测试样例，以便确认小屋没有虚构研究结论。

#### Acceptance Criteria

1. THE Live_Adapter SHALL 把其发出的每条事件的 Data_Source 标记为 `live`，事件载荷中自带的任何来源字段均不改变该标记。
2. THE Replay_Adapter SHALL 把其发出的每条事件的 Data_Source 标记为 `replay`，Requirement 5.5 规定的情形除外。
3. THE Test_Adapter SHALL 把其发出的每条事件的 Data_Source 标记为 `test`，事件载荷中自带的任何来源字段均不改变该标记。
4. THE Event_Ingest SHALL 以适配器标记的 Data_Source 为唯一分类依据，忽略事件载荷中的 `is_replay` 字段，并把 Data_Source 随事件一并写入 Archive_Store 与 Local_Persistence；此后切换 Connection_Mode 或刷新页面都不改变已存记录的 Data_Source。
5. IF Replay_Adapter 读取的事件通过 Event_Parser 校验，且其 ResearchArtifact 的 source_url 去除首尾空白后为空字符串，THEN THE Replay_Adapter SHALL 把该事件的 Data_Source 标记为 `test`，并由 Provenance_Drawer 在该记录中显示一条说明，指出该记录因缺少来源链接而降级为 TEST。
6. THE Hearth_App SHALL 把本轮内置的全部示例事件作为 Test_Adapter 数据集提供，这些事件的 Data_Source 全部为 `test`，且任何内置示例事件都不出现在 Replay_Adapter 的数据集中。
7. THE Hearth_App SHALL 在每个 Provenance_Drawer、每条 Event_Log 事件条目、每个 Archive_Scroll 和每个角色演出气泡上，无需悬停或点击即可直接显示该记录的 Data_Source 标签，标签文字分别为 `LIVE`、`REPLAY`、`TEST`，三种标签的颜色两两不同。
8. THE Hearth_App SHALL 在顶部始终显示当前 Connection_Mode，文字为 `LIVE`、`REPLAY` 或 `TEST` 之一。
9. WHEN 用户在顶部选择另一个 Connection_Mode，THE Hearth_App SHALL 在 1 秒内停止原模式对应的适配器、启动新模式对应的适配器并更新顶部显示的 Connection_Mode，Archive_Store 中已存的记录及其 Data_Source 标签保持不变。
10. IF 当前 Connection_Mode 为 REPLAY 且工作区未提供 Replay_Snapshot，THEN THE Hearth_App SHALL 以 Status_Notice 显示"暂无真实历史快照 / No real replay snapshot"，Replay_Adapter 不发出任何事件，且不用 Test_Adapter 数据集代替。
11. THE Hearth_App SHALL 仅展示事件载荷中原样提供的研究结论、授权信息（license_spdx、compliance_note、license_source）与审稿理由（verdict_reason）文字，不对这些内容进行生成、补全或改写。
12. IF Requirement 5.11 所列的某个字段在事件中不存在、为 null，或去除首尾空白后为空字符串，THEN THE Hearth_App SHALL 在 Requirement 5.7 所列的每个展示位置上用"未提供 / Not provided"代替该字段，且不把该记录显示为失败或拒稿。

### Requirement 6: LIVE 连接与小z狐断线守卫

**User Story:** 作为用户，我想在后端断线时看到小z狐蜷缩在壁炉前，而不是刺眼的报错弹窗，以便平静地知道小屋暂时离线并可切换到其他模式。

#### Acceptance Criteria

1. WHEN 用户在顶部 Connection_Mode 中选择 LIVE 模式，THE Live_Adapter SHALL 在 1 秒内通过 EventSource 发起对 `https://bluefatfish.co.uk/api/events/stream` 的订阅，并在收到 EventSource 打开连接通知后进入"已连接"状态。
2. WHEN Live_Adapter 收到一条心跳消息（后端约每 15 秒发送一次）或任意一条事件，THE Live_Adapter SHALL 把断线计时器重置为 30 秒，允许连续漏收 1 次心跳而不判定断线。
3. IF Live_Adapter 处于"已连接"状态时连续 30 秒未收到心跳消息或事件，或 EventSource 报告连接错误，或发起订阅后 30 秒内未收到打开连接通知，THEN THE Live_Adapter SHALL 进入"断线"状态，并在每次从"已连接"或"连接中"转入"断线"时只产生一条带唯一 event_id、Data_Source 为 `live` 的 `system.disconnected` 事件，同一断线期间后续的重连失败不再产生新的 `system.disconnected` 事件。
4. WHILE Connection_Mode 为 LIVE 且 Live_Adapter 处于"断线"状态（离线只读快照状态：界面只展示 Archive_Store 中已保存的数据），THE Character_State_Machine SHALL 在进入断线后 1 秒内让 Fox_Guard 显示在壁炉正前方、挡住部分火光、抱着"休息中 zzz"木牌的蜷缩状态；该状态不经过 Director_Queue 或 Pending_Batch，且不受 Pomodoro_Timer 模式或 Focus_Quiet_Toggle 影响。
5. WHILE Live_Adapter 处于"断线"或重连过程中，THE Hearth_App SHALL 以 Fox_Guard 的蜷缩状态和 Event_Log 中的 `system.disconnected` 事件条目作为唯一的断线提示，不显示报错弹窗、模态对话框、提示条或红色错误提示。
6. WHEN 用户点击 Fox_Guard 的木牌，THE Hearth_App SHALL 打开连接面板，面板显示当前连接状态（"断线"或"重连中"）、下一次自动重连前的剩余秒数，以及"重新连接 LIVE"、"切换到 REPLAY"、"切换到 TEST"三个选项。
7. WHEN 用户在连接面板中选择"重新连接 LIVE"，THE Live_Adapter SHALL 立即发起一次重连，并把退避间隔重置为 5 秒。
8. WHILE Connection_Mode 为 LIVE 且 Live_Adapter 处于"断线"状态，THE Live_Adapter SHALL 按 5、10、20、40、60 秒的指数退避间隔自动尝试重连，达到 60 秒后保持每 60 秒一次，不设重连次数上限。
9. WHEN Live_Adapter 断线后重新收到 EventSource 打开连接通知，THE Live_Adapter SHALL 回到"已连接"状态并把退避间隔重置为 5 秒，THE Character_State_Machine SHALL 在 1 秒内让 Fox_Guard 离开壁炉正前方并恢复 Requirement 12.19 所述的默认状态，连接面板若处于打开状态则自动关闭。
10. WHEN 用户在连接面板或顶部 Connection_Mode 中从 LIVE 切换到 REPLAY 或 TEST，THE Live_Adapter SHALL 关闭 EventSource 连接并停止全部自动重连尝试，THE Character_State_Machine SHALL 在 1 秒内让 Fox_Guard 离开壁炉正前方，Connection_Mode 显示所选的新模式。
11. WHILE Live_Adapter 处于"断线"状态，THE Hearth_App SHALL 保留 Archive_Store、Pending_Batch、Director_Queue 与 Played_Ledger 中的全部已有数据，Archive_Room 与 Provenance_Drawer 仍可正常浏览；重连成功后再次收到的已存档事件按 Requirement 8.2 去重，不再次进入 Director_Queue。

### Requirement 7: REPLAY 与 TEST 数据集回放

**User Story:** 作为演示者，我想一键回放历史快照或测试样例事件流，以便在离线环境中演示完整交互闭环。

#### Acceptance Criteria

1. THE Test_Adapter SHALL 内置至少 4 条示例事件流，每条事件流是共享同一 run_id、以 `research.started` 开头的有序 AgentEvent 序列，并分别以 `review.accepted`、`review.rejected`（扔入壁炉）、`review.revision_requested`（盖章退回）、`compliance.warning` 四种结局之一结束，四种结局各至少出现一次。
2. THE Test_Adapter SHALL 另外内置示例事件流，使 `research.empty`、`research.blocked`、`research.unknown`、`review.blocked`、`compliance.clear`、`compliance.unknown` 这 6 种 EventType 中的每一种都至少出现在一条示例事件流中。
3. THE Test_Adapter SHALL 在每条示例 ResearchArtifact 的 title 或 summary 中包含"测试样例 / Test sample"字样，并将 source_url 设为 `example.com`、`example.org` 等明确的示例域名下的 URL 或空字符串。
4. THE Test_Adapter SHALL 提供两个 Test_Scenario："全部示例 / All samples"按顺序包含 Requirement 7.1 与 7.2 的全部示例事件流；"专注期拒稿 / Focus rejection"只包含一条携带 verdict 为 `rejected` 的 ResearchArtifact 的 `review.rejected` 事件，其 source_url 为示例域名下的 URL。
5. WHILE Connection_Mode 为 TEST，THE Hearth_App SHALL 在 Dock 的"▶ 回放事件"按钮旁显示 Test_Scenario 选择控件，默认选中"全部示例 / All samples"。
6. WHEN 用户在 Connection_Mode 为 REPLAY 或 TEST 时点击 Dock 中的"▶ 回放事件"按钮，THE Hearth_App SHALL 让 Replay_Adapter（REPLAY 模式）或 Test_Adapter（TEST 模式，按当前选中的 Test_Scenario）按数据集顺序把事件逐条发给 Event_Ingest，相邻两条事件的发出间隔为 1000 毫秒（允许误差 ±200 毫秒）。
7. WHERE 工作区提供了 Replay_Snapshot，THE Replay_Adapter SHALL 在回放时按事件 timestamp 升序发出 Replay_Snapshot 中通过 Event_Parser 校验的事件，timestamp 相同的事件保持其在 Replay_Snapshot 中的原始顺序。
8. IF Replay_Snapshot 存在但其中没有任何事件通过 Event_Parser 校验，THEN THE Hearth_App SHALL 按 Requirement 5.10 显示"暂无真实历史快照 / No real replay snapshot"，Replay_Adapter 不发出事件。
9. IF Replay_Snapshot 中只有部分事件未通过 Event_Parser 校验，THEN THE Replay_Adapter SHALL 跳过这些事件并发出其余有效事件，并在回放结果摘要中注明被跳过的事件数量。
10. WHILE Replay_Adapter 或 Test_Adapter 正在回放，THE Hearth_App SHALL 将"▶ 回放事件"按钮显示为禁用的进行中状态，并忽略对该按钮的重复点击。
11. WHEN 回放的最后一条事件发出，THE Hearth_App SHALL 恢复"▶ 回放事件"按钮为可点击状态，并生成一条回放结果摘要，注明本次发出的事件数量、因已接收而被 Event_Ingest 去重跳过的事件数量与因校验失败跳过的事件数量。
12. WHILE Pomodoro_Timer 处于 Focus 模式且 Focus_Quiet_Toggle 开启，THE Hearth_App SHALL 只把回放结果摘要写入 Event_Log 系统条目；在其他状态下，THE Hearth_App SHALL 把回放结果摘要写入 Event_Log 系统条目并以 Status_Notice 显示。
13. WHILE Connection_Mode 为 LIVE，THE Hearth_App SHALL 将"▶ 回放事件"按钮显示为禁用状态，Replay_Adapter 与 Test_Adapter 不发出事件。
14. IF 回放的数据集中某条事件的 event_id 已被 Event_Ingest 接收过，THEN THE Event_Ingest SHALL 按 Requirement 8.2 丢弃该事件，不加入 Pending_Batch 或 Director_Queue，也不在 Archive_Store 中重复创建记录。

### Requirement 8: 事件接收、去重与存档

**User Story:** 作为用户，我想让每条事件到达时立即进入档案且只记录一次，以便即使断线重连或刷新页面也不会出现重复或丢失的记录。

#### Acceptance Criteria

1. WHEN Event_Ingest 收到一条 event_id 未存在于 Archive_Store 的 AgentEvent，THE Event_Ingest SHALL 先为该事件创建一条 Archive_Record（事件携带 ResearchArtifact 时包含该 ResearchArtifact 的全部字段；事件不携带 ResearchArtifact 时只包含事件字段，例如 `system.disconnected`）并完成写入 Local_Persistence 的尝试，之后才把事件交给 Pending_Batch、Director_Queue 或 Fox_Guard 状态更新。
2. IF Event_Ingest 收到的 AgentEvent 的 event_id 已存在于 Archive_Store（无论来自 Live_Adapter、Replay_Adapter 还是 Test_Adapter，也无论原记录是本次会话写入还是从 Local_Persistence 恢复），THEN THE Event_Ingest SHALL 丢弃该重复事件，保持 Archive_Store 中首次写入的 Archive_Record 不变，且不把该事件加入 Pending_Batch、Director_Queue 或 Event_Log。
3. FOR ALL AgentEvent 序列，把同一序列重复交给 Event_Ingest 两次后，Archive_Store、Pending_Batch、Director_Queue 与 Event_Log 的内容 SHALL 与只交一次时相同（幂等属性）。
4. WHEN 页面重新加载，THE Archive_Store SHALL 从 Local_Persistence 恢复全部已存档的 Archive_Record，恢复后的每条记录字段值与写入前相同，记录数量与刷新前已写入 Local_Persistence 的数量相同，排列顺序与原接收顺序相同。
5. THE Archive_Store SHALL 保留 verdict 为 `rejected` 的 ResearchArtifact 的全部字段，包括 title、summary、source_url、verdict 与 verdict_reason。
6. WHEN Event_Ingest 收到一条 event_id 未存在于 Archive_Store 的 AgentEvent，THE Event_Log SHALL 按接收顺序追加一条事件条目，内容包括该事件的 timestamp、EventType、Data_Source 与 event_id。
7. WHEN Burn_Effect 播放或播放结束，THE Archive_Store SHALL 保持其中所有 Archive_Record 的数量与字段值不变。
8. IF 写入 Local_Persistence 失败（例如存储不可用或空间已满），THEN THE Hearth_App SHALL 把已接收记录继续保留在当前页面的 Archive_Store 中，以 Status_Notice 显示一条说明本地保存失败、刷新页面可能丢失记录的警告，并在 Archive_Store 下一次发生变化时重新尝试写入全部未保存的记录。
9. IF 页面重新加载时 Local_Persistence 中的存档数据全部或部分无法解析，THEN THE Archive_Store SHALL 恢复所有可解析的记录、丢弃无法解析的记录，THE Hearth_App SHALL 以 Status_Notice 显示一条说明部分存档未能恢复的警告并照常完成加载。

### Requirement 9: FIFO 演出队列

**User Story:** 作为用户，我想让多条同时到达的事件按顺序逐条演出，以便动画不会互相覆盖，并且每条事件只演出一次。

#### Acceptance Criteria

1. WHILE Hearth_App 处于 Playable_State 且 Director_Queue 中至少有一条未演出事件，THE Director_Queue SHALL 按事件进入队列的顺序逐条播放演出，同一时刻只播放一条演出，前一条演出播放完成后才开始下一条。
2. THE Director_Queue SHALL 让每条演出从开始到播放完成至少持续一个最短演出时长；最短演出时长默认 2000 毫秒，可配置范围为 500 至 10000 毫秒，配置值超出该范围时使用 2000 毫秒。
3. WHEN 一条演出播放完成，THE Director_Queue SHALL 先把该事件的 event_id 写入 Played_Ledger、把该事件从 Director_Queue 队首移除，并把两者写入 Local_Persistence，然后才开始播放队列中的下一条事件。
4. IF 进入 Director_Queue 的事件的 event_id 已存在于 Played_Ledger，或与队列中尚未演出的某条事件相同，THEN THE Director_Queue SHALL 不再演出该事件，队列中只保留最早入队的那一条。
5. FOR ALL 进入 Director_Queue 的事件序列，实际演出的事件顺序 SHALL 等于去除重复 event_id 和已演出 event_id 后的入队顺序，并且每个 event_id 最多完整演出一次（FIFO 不变量）。
6. WHEN Director_Queue 的内容发生变化（入队或完成演出后移除），THE Director_Queue SHALL 在处理下一条事件之前把尚未完成演出事件的完整记录与顺序写入 Local_Persistence。
7. WHEN 页面重新加载，THE Director_Queue SHALL 在播放任何演出之前从 Local_Persistence 恢复 Played_Ledger 与尚未完成演出事件的顺序；Played_Ledger 中已有的 event_id 在之后任意次数的刷新后都不再演出。
8. IF 页面在某条演出播放过程中被刷新，THEN THE Director_Queue SHALL 把该事件视为未演出，该事件仍位于持久化 Director_Queue 的队首且不在 Played_Ledger 中，并在 Hearth_App 下一次处于 Playable_State 时从头完整播放该事件一次。
9. WHEN Pending_Batch 按 Requirement 11.6 或 Requirement 11.10 释放事件，THE Director_Queue SHALL 把释放的事件按 Event_Ingest 接收顺序追加到队列末尾，并在 Hearth_App 处于 Playable_State 时于 1000 毫秒内开始播放（先播放 Requirement 11.9 的入场演出，再播放第一条未演出事件）。
10. WHILE Hearth_App 不处于 Playable_State，THE Director_Queue SHALL 不启动新的演出，已在播放的演出继续播放到结束，未演出事件保留在队列中；WHEN Hearth_App 重新进入 Playable_State 且队列非空，THE Director_Queue SHALL 在 1000 毫秒内开始播放队首事件。
11. IF 向 Local_Persistence 写入 Played_Ledger 失败，THEN THE Director_Queue SHALL 把该 event_id 保留在当前页面会话的 Played_Ledger 中，使本次会话内不再重复演出该事件，并在 Event_Log 中记录一条持久化失败的系统条目。

### Requirement 10: 番茄钟

**User Story:** 作为用户，我想用右侧羊皮纸番茄钟管理专注和休息，以便小屋的动态只在我休息时出现。

#### Acceptance Criteria

1. THE Pomodoro_HUD SHALL 提供 Focus（25 分钟）、Short_Break（5 分钟）、Long_Break（15 分钟）、Idle 四种模式切换控件，并以可见的高亮状态标示当前模式，任一时刻只有一个模式被高亮。
2. WHILE Pomodoro_Timer 处于 Focus、Short_Break 或 Long_Break 模式，THE Pomodoro_HUD SHALL 以 MM:SS 格式显示剩余时间，起始值分别为 25:00、05:00、15:00，每 1 秒更新一次并递减至 00:00，显示值与"该阶段结束时间戳减去当前时间"的偏差不超过 1 秒。
3. WHEN Focus 模式倒计时到达 00:00，THE Pomodoro_Timer SHALL 在 1 秒内自动切换到 Short_Break 模式，并从 05:00 开始新的倒计时。
4. WHEN Short_Break 或 Long_Break 模式倒计时到达 00:00，THE Pomodoro_Timer SHALL 在 1 秒内切换到 Idle 模式。
5. WHEN Pomodoro_Timer 的模式发生变化（包括用户手动切换与倒计时结束后的自动切换），THE Pomodoro_Timer SHALL 在 1 秒内把当前模式与该阶段的结束时间戳写入 Local_Persistence，当前模式为 Idle 时记录中不包含结束时间戳。
6. WHEN 页面重新加载且 Local_Persistence 中记录的模式为 Focus、Short_Break 或 Long_Break 且其结束时间尚未到达，THE Pomodoro_Timer SHALL 恢复该模式，并以"记录的结束时间戳减去当前时间"作为剩余时间继续倒计时。
7. WHEN 页面重新加载且 Local_Persistence 中记录的 Focus 阶段结束时间已过去，THE Pomodoro_Timer SHALL 进入 Short_Break 模式，以重新加载时刻为起点从 05:00 开始倒计时，并将新的模式与结束时间戳写入 Local_Persistence；该切换视为从 Focus 进入 Release_Phase。
8. WHEN 用户点击 Dock 中的"专注计时"按钮，THE Hearth_App SHALL 切换 Pomodoro_HUD 的显示与隐藏状态，隐藏 Pomodoro_HUD 不暂停、不重置 Pomodoro_Timer 的当前模式与倒计时。
9. WHEN 用户点击 Pomodoro_HUD 中的某个模式切换控件（包括当前已处于的模式），THE Pomodoro_Timer SHALL 立即切换到该模式；对于 Focus、Short_Break、Long_Break，从该模式的完整时长（25:00、05:00、15:00）开始新的倒计时并丢弃此前阶段的剩余时间；从 Focus 手动切换到 Short_Break、Long_Break 或 Idle 视为从 Focus 进入 Release_Phase。
10. WHILE Pomodoro_Timer 处于 Idle 模式，THE Pomodoro_HUD SHALL 显示 Idle 模式名称，且不显示倒计时数字。
11. IF 页面重新加载时 Local_Persistence 中没有番茄钟记录、记录无法解析、记录的模式为 Idle，或记录的 Short_Break 或 Long_Break 阶段结束时间已过去，THEN THE Pomodoro_Timer SHALL 进入 Idle 模式，不弹出错误提示，并将 Idle 模式写入 Local_Persistence。

### Requirement 11: 专注期静默缓冲

**User Story:** 作为专注中的用户，我想让新成果先被安静地收好，只在烟囱冒一点金色火星，以便我不被打扰，休息时再一次性看到演出。

#### Acceptance Criteria

1. WHILE Focus_Quiet_Toggle 开启且 Pomodoro_Timer 处于 Focus 模式，WHEN Event_Ingest 存档一条 EventType 不是 `system.disconnected` 且 event_id 不在 Played_Ledger 中的新事件，THE Event_Ingest SHALL 把该事件追加到 Pending_Batch 末尾，不放入 Director_Queue。
2. WHILE Pending_Batch 中至少有 1 条事件，THE Main_Hearth_Room SHALL 显示 Chimney_Spark：事件进入空的 Pending_Batch 后 1 秒内开始显示，Pending_Batch 变为 0 条事件后 1 秒内停止显示。
3. WHILE Pomodoro_Timer 处于 Focus 模式且 Focus_Quiet_Toggle 开启，THE Hearth_App SHALL 只用 Chimney_Spark 提示 Pending_Batch 中的事件，不显示弹窗、浏览器通知、Toast 或 Status_Notice 事件提示，不播放声音，也不播放任何角色演出；本条不限制 Requirement 11.8 规定的 Fox_Guard 连接状态显示，也不限制 Event_Log 与 Archive_Store 的记录更新。
4. WHEN Pending_Batch 的内容发生变化（追加、释放或清空），THE Pending_Batch SHALL 在处理下一条事件之前把全部事件及其接收顺序写入 Local_Persistence。
5. WHEN 页面重新加载，THE Pending_Batch SHALL 从 Local_Persistence 按原接收顺序恢复全部 event_id 不在 Played_Ledger 中的事件；如果恢复后的 Pomodoro_Timer 处于 Focus 模式且 Focus_Quiet_Toggle 开启，Pending_Batch 继续缓冲，Chimney_Spark 按 Requirement 11.2 显示。
6. WHEN Pomodoro_Timer 从 Focus 模式进入 Release_Phase（包括 Requirement 10.3 的倒计时结束、Requirement 10.9 的手动切换与 Requirement 10.7 的重新加载时 Focus 已过期），或页面重新加载后恢复的 Pomodoro_Timer 处于 Release_Phase 且 Pending_Batch 中至少有 1 条事件，THE Pending_Batch SHALL 按事件接收顺序把 event_id 不在 Played_Ledger 中的全部事件移入 Director_Queue 末尾，每个 event_id 只移入 1 次，然后把 Pending_Batch 清空为 0 条事件。
7. WHILE Pomodoro_Timer 处于 Release_Phase 或 Focus_Quiet_Toggle 关闭，WHEN Event_Ingest 存档一条 EventType 不是 `system.disconnected` 且 event_id 不在 Played_Ledger 中的新事件，THE Event_Ingest SHALL 把该事件直接追加到 Director_Queue 末尾，不放入 Pending_Batch。
8. WHEN Event_Ingest 收到 `system.disconnected` 事件，THE Event_Ingest SHALL 不把该事件放入 Pending_Batch 或 Director_Queue，并在 1 秒内更新 Fox_Guard 状态，Pomodoro_Timer 模式与 Focus_Quiet_Toggle 状态不影响这一行为。
9. WHEN Pending_Batch 按 Requirement 11.6 或 Requirement 11.10 释放了至少 1 条事件，THE Character_State_Machine SHALL 在播放本批第 1 条事件前播放 1 次时长不超过 1500 毫秒的 Fish_Agent 从烟囱滑入壁炉前的入场演出；Pending_Batch 释放时为 0 条事件则不播放该入场演出。
10. WHILE Pomodoro_Timer 处于 Focus 模式，WHEN 用户把 Focus_Quiet_Toggle 从开启切换为关闭，THE Pending_Batch SHALL 按 Requirement 11.6 的顺序和去重规则把全部事件移入 Director_Queue 并清空 Pending_Batch。
11. IF 写入 Local_Persistence 失败，THEN THE Pending_Batch SHALL 在内存中保留全部事件并继续按 Requirement 11.1 至 11.10 运行，同时在 Event_Log 中加入 1 条说明本地保存失败、刷新后缓冲事件可能丢失的系统条目，不显示弹窗也不播放声音。
12. WHEN 用户切换 Focus_Quiet_Toggle，THE Hearth_App SHALL 把新状态写入 Local_Persistence；WHEN 页面重新加载，THE Hearth_App SHALL 恢复该状态，Local_Persistence 中没有该记录或记录无法解析时 Focus_Quiet_Toggle 为开启。

### Requirement 12: 角色状态机与诚实演出

**User Story:** 作为用户，我想看到五个角色按真实事件类型做出各自不同的动作，以便从角色行为直接读懂研究进展，且空结果、被拦截与未知状态不会被演成失败。

#### Acceptance Criteria

1. WHILE Director_Queue 中没有正在播放的演出，THE Character_State_Machine SHALL 让 Penguin_Agent、Imp_Auditor 与 Dragon_Archivist 处于打盹状态并各在头顶显示一个 Zzz 标记，并让 Fish_Agent 处于壁炉前的待机状态（舔草莓冰棍）；Dragon_Archivist 在 Archive_Room 中的状态按 Requirement 12.14 处理。
2. WHEN Director_Queue 开始播放 `research.started` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 播放离开房间的动作，并在该演出结束前不让 Fish_Agent 出现在 Main_Hearth_Room 内。
3. WHEN Director_Queue 开始播放 `research.progress` 或 `review.revision_requested` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 播放敲击头顶铁锅并冒出蒸汽的动作；对 `review.revision_requested`，该动作在 Penguin_Agent 退回手稿（Requirement 12.11）之后播放。
4. WHEN Director_Queue 开始播放 `research.completed` 或 `research.failed` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 播放从烟囱倒栽葱滑入壁炉前的动作；对 `research.completed`，Fish_Agent 手持手稿并显示"研究完成 / Research completed"气泡；对 `research.failed`，Fish_Agent 不持手稿并显示"研究失败 / Research failed"气泡。
5. WHEN Director_Queue 开始播放 `research.empty` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 进入"搜索完成，未找到结果 / Searched, nothing found"状态，该状态的动作标识与气泡文案均不同于 `research.failed` 所用的动作标识与气泡文案。
6. WHEN Director_Queue 开始播放 `research.blocked` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 进入"被登录或验证码拦截 / Blocked by login or captcha"状态，该状态的动作标识与气泡文案均不同于 `research.failed` 所用的动作标识与气泡文案。
7. WHEN Director_Queue 开始播放 `research.unknown` 事件，THE Character_State_Machine SHALL 让 Fish_Agent 进入"超时或状态不明 / Timed out or unknown"状态，该状态的动作标识与气泡文案均不同于 `research.failed` 所用的动作标识与气泡文案。
8. WHEN Director_Queue 开始播放 `review.started` 事件，THE Character_State_Machine SHALL 让 Penguin_Agent 移除 Zzz 标记、睁眼，并接过 Fish_Agent 递来的手稿。
9. WHEN Director_Queue 开始播放 `review.accepted` 事件，THE Character_State_Machine SHALL 让 Penguin_Agent 点头并把手稿放入右侧书架，同时让 Fish_Agent 进入庆祝状态，且不触发 Burn_Effect。
10. WHEN Director_Queue 开始播放 `review.rejected` 事件，THE Character_State_Machine SHALL 让 Penguin_Agent 把手稿扔进壁炉并触发 Burn_Effect，Burn_Effect 结束后该事件的 Archive_Record（含 verdict_reason）保持不变并可在 Archive_Room 中查到。
11. WHEN Director_Queue 开始播放 `review.revision_requested` 事件，THE Character_State_Machine SHALL 让 Penguin_Agent 在手稿上盖修订印章并退回给 Fish_Agent，且不触发 Burn_Effect。
12. WHEN Director_Queue 开始播放 `review.blocked` 事件，THE Character_State_Machine SHALL 让 Penguin_Agent 进入"审稿受阻 / Review blocked"状态，该状态的动作标识与气泡文案均不同于 `review.rejected`，手稿保留在 Penguin_Agent 手中，且不触发 Burn_Effect。
13. WHEN Director_Queue 开始播放 `compliance.warning`、`compliance.clear` 或 `compliance.unknown` 事件，THE Character_State_Machine SHALL 让 Imp_Auditor 移除 Zzz 标记并醒来，并按事件类型分别显示"发现授权风险 / License risk"、"未发现授权冲突 / No conflict found"、"授权无法判断 / License undetermined"三种状态，三种状态的动作标识与气泡文案两两不同。
14. WHEN 用户进入 Archive_Room，THE Character_State_Machine SHALL 让 Dragon_Archivist 移除 Zzz 标记并播放半睁眼抬头动作；WHEN 用户离开 Archive_Room，THE Character_State_Machine SHALL 让 Dragon_Archivist 回到 Requirement 12.1 所述的打盹状态。
15. FOR ALL 属于 `research.empty`、`research.blocked`、`research.unknown`、`review.blocked`、`compliance.unknown` 的 EventType，Character_State_Machine 产生的角色状态 SHALL 在动作标识与气泡文案上均不同于 `research.failed` 与 `review.rejected` 产生的角色状态，且这五种事件均不触发 Burn_Effect。
16. WHEN 一条演出结束且 Director_Queue 为空，THE Character_State_Machine SHALL 让各角色回到 Requirement 12.1 所述的默认状态；WHEN 一条演出结束且 Director_Queue 非空，THE Character_State_Machine SHALL 直接进入下一条事件对应的角色状态，期间不回到默认状态。
17. THE Character_State_Machine SHALL 让本需求中的每条气泡文案按 I18n_Module 当前语言显示：zh-CN 下显示斜杠前的中文文案，en 下显示斜杠后的英文文案。
18. IF 某角色状态对应的 Asset_Slot 缺失素材（包括本轮的 Imp_Auditor），THEN THE Hearth_App SHALL 在该位置渲染 Placeholder，同时照常显示该状态的气泡文案，使 Requirement 12.5–12.7、12.12、12.13、12.15 要求的状态区分不依赖美术素材。
19. THE Character_State_Machine SHALL 只根据连接状态决定 Fox_Guard 的状态：WHILE Connection_Mode 为 LIVE 且 Live_Adapter 处于"断线"状态，Fox_Guard 处于 Requirement 6.4 所述的蜷缩状态；其他情况下 Fox_Guard 处于不在壁炉正前方的默认状态，Director_Queue 的演出不改变 Fox_Guard 状态。

### Requirement 13: 授权合规展示

**User Story:** 作为评审，我想看到小恶魔给出的授权结论都有可查的依据，以便确认没有 LLM 凭空猜测的授权信息。

#### Acceptance Criteria

1. THE Hearth_App SHALL 在 Provenance_Drawer 中原样展示事件载荷中的 license_spdx 与 compliance_note 字符串，不做大小写转换、别名归一或内容改写，也不依据 source_url、title、summary 或任何其他字段推断或补全授权信息。
2. WHEN Provenance_Drawer 打开某条 ResearchArtifact，THE Hearth_App SHALL 按以下映射显示 license_source：`github_api` 显示为"GitHub API"，`license_file` 显示为"LICENSE 文件 / LICENSE file"，`none` 显示为"无 LICENSE 文件 / No LICENSE file"，`unknown` 显示为"未知 / Unknown"，显示语言跟随 I18n_Module 当前语言。
3. IF ResearchArtifact 的 license_source 为 `none`，THEN THE Hearth_App SHALL 在 License_Badge 中显示"未授权，预设保留所有权利 / No license: all rights reserved by default"；若该条同时带有非空 license_spdx，则在 License_Badge 旁原样显示该值并附加"依据冲突 / Basis conflict"标注。
4. IF ResearchArtifact 提供非空 license_spdx 但缺少 license_source，THEN THE Hearth_App SHALL 在 License_Badge 中原样显示 license_spdx，并在其旁显示"依据缺失 / Basis missing"标注。
5. IF ResearchArtifact 的 license_source 为 `unknown`，或 license_spdx 去除首尾空白后为空且 license_source 缺失，THEN THE Hearth_App SHALL 在 License_Badge 中显示"授权状态未知 / License unknown"，且 License_Badge 中不显示任何 SPDX 标识。
6. IF ResearchArtifact 的 compliance_note 缺失或去除首尾空白后为空字符串，THEN THE Hearth_App SHALL 在 Provenance_Drawer 的合规说明位置显示"未提供 / Not provided"，不生成替代文本。
7. WHEN 用户点击 Imp_Auditor 角色，THE Hearth_App SHALL 打开 Imp_Auditor 说明面板，以不随事件数据变化的静态说明列出以下全部 4 类典型授权冲突：GPL 代码混入 MIT 项目、CC BY-SA 的相同方式共享要求、CC BY-NC 的禁止商用要求、模型授权禁止用输出训练其他模型。
8. WHEN Director_Queue 播放 EventType 为 `compliance.warning`、`compliance.clear` 或 `compliance.unknown` 的事件，THE Imp_Auditor SHALL 切换到与该 EventType 对应的状态，三种 EventType 各对应一个状态，且 `compliance.unknown` 不使用 `compliance.warning` 的状态。
9. WHILE Director_Queue 正在播放 EventType 不以 `compliance.` 开头的事件，THE Imp_Auditor SHALL 保持该演出开始时的状态不变；Director_Queue 变为空时 Imp_Auditor 仍按 Requirement 12.16 回到默认打盹状态。本轮不提供浏览器扩展 DOM 风险事件接口。

### Requirement 14: 来源详情抽屉

**User Story:** 作为用户，我想点击书架、桌上手稿或档案卷轴查看完整来源信息，以便追溯每条研究的原始链接和审稿理由。

#### Acceptance Criteria

1. WHEN 用户点击 Main_Hearth_Room 中绑定了 Archive_Scroll 的书架条目或书桌手稿，或点击 Archive_Room 中的 Archive_Scroll，THE Hearth_App SHALL 在 300 毫秒内打开 Provenance_Drawer，显示该 Archive_Scroll 所展示的 ResearchArtifact；若 Provenance_Drawer 已处于打开状态，则用新点击对象的内容替换抽屉内容，不叠加打开第二个抽屉。
2. WHEN 用户点击 Event_Log 中带有 ResearchArtifact 的事件条目，THE Hearth_App SHALL 打开 Provenance_Drawer，显示该事件自身 Archive_Record 中的 ResearchArtifact。
3. THE Provenance_Drawer SHALL 显示 run_id、candidate_id、title、summary、source_url、license_spdx、license_source、compliance_note、verdict、verdict_reason、timestamp 与 Data_Source 标签共 12 项以及 License_Badge，每项附带由 I18n_Module 按当前界面语言提供的字段名称；verdict 为 `rejected` 的 ResearchArtifact 同样显示全部 12 项（包括 verdict_reason），不受 Burn_Effect 影响。
4. THE Provenance_Drawer SHALL 显示同一 Artifact_Key 下全部 Archive_Record 的事件历史列表，每项包含 event_id、EventType、timestamp 与 Data_Source 标签，按接收顺序排列。
5. THE Provenance_Drawer SHALL 把以 `http://` 或 `https://` 开头的 source_url 渲染为在新标签页打开的外部链接，链接文字显示完整 source_url 原文，并对链接设置 `rel="noopener noreferrer"`。
6. IF source_url 去除首尾空白后非空，且不以 `http://` 或 `https://` 开头（前缀比较不区分大小写，例如 `javascript:`、`ftp://` 或无协议文本），THEN THE Provenance_Drawer SHALL 以不可点击的纯文本显示 source_url 原文，并在其旁标注"链接无效 / Invalid link"。
7. WHEN Provenance_Drawer 处于打开状态时用户点击关闭按钮或按下 Esc 键，THE Hearth_App SHALL 在 300 毫秒内关闭 Provenance_Drawer，Archive_Store 中的数据和当前场景保持不变。
8. IF ResearchArtifact 中某字段缺失、为 null 或去除首尾空白后为空字符串（包括为空的 source_url），THEN THE Provenance_Drawer SHALL 在该字段位置显示"未提供 / Not provided"，不用推断值、默认值或其他字段内容代替；license_source 为 `unknown` 时原样按 Requirement 13.2 显示为"未知 / Unknown"，不显示为 `none` 的文案。
9. IF 用户点击的书架或书桌手稿位置当前没有绑定任何 Archive_Scroll，THEN THE Hearth_App SHALL 不打开 Provenance_Drawer，并显示说明暂无可查看研究档案的提示文案，不显示虚构的示例内容。
10. THE Provenance_Drawer SHALL 显示每个字段的完整原文，不截断、不加省略号；IF 内容总高度超过抽屉可视高度，THEN THE Provenance_Drawer SHALL 在抽屉内部提供垂直滚动。
11. THE Hearth_App SHALL 把 Main_Hearth_Room 书架条目绑定到展示 verdict 为 `accepted`、且其 Archive_Record 的 event_id 已在 Played_Ledger 中的 Archive_Scroll，把书桌手稿绑定到其 Archive_Record 的 event_id 已在 Played_Ledger 中、接收序号最大的 Archive_Scroll。

### Requirement 15: 档案室检索

**User Story:** 作为用户，我想在小肥龙的档案室里按状态检索全部历史研究，以便找回被扔进壁炉的稿件原文和理由。

#### Acceptance Criteria

1. WHEN 用户进入 Archive_Room，THE Archive_Room SHALL 以木筐卷轴与雕花宝箱的形式为 Archive_Store 中每个 Artifact_Key 列出恰好一个 Archive_Scroll，每个 Archive_Scroll 至少显示 title、verdict、Data_Source 与 timestamp，按 timestamp 从新到旧排列，timestamp 相同时按 run_id 与 candidate_id 的字典序排列。
2. THE Archive_Room SHALL 提供按 verdict 筛选的控件，选项为全部、Accepted、Rejected、Revision Requested、Blocked、Pending、Empty、Unknown，后 7 项分别对应 verdict 值 `accepted`、`rejected`、`revision_requested`、`blocked`、`pending`、`empty`、`unknown`，用户每次进入 Archive_Room 时该控件默认选中"全部"。
3. WHEN 用户选择某个单一 verdict 筛选项，THE Archive_Room SHALL 仅显示 verdict 等于该筛选项对应值的 Archive_Scroll，并显示当前筛选结果的数量。
4. FOR ALL Archive_Store 内容与 Data_Source 筛选条件，7 个单一 verdict 筛选项的结果数量之和 SHALL 等于"全部"筛选项的结果数量，且每个 Archive_Scroll 恰好出现在一个单一 verdict 筛选项的结果中（筛选完整性属性）。
5. THE Archive_Room SHALL 提供按 Data_Source 筛选的控件，选项为全部、LIVE、REPLAY、TEST，默认选中"全部"；WHEN verdict 筛选与 Data_Source 筛选同时生效，THE Archive_Room SHALL 仅显示同时满足两个条件的 Archive_Scroll。
6. IF 某个 Archive_Scroll 展示的 verdict 为 `rejected` 且其 Archive_Record 的 event_id 已在 Played_Ledger 中，THEN THE Archive_Room SHALL 在该卷轴上显示"已焚于壁炉，记录保留 / Burned in hearth, record kept"标记，该条目仍可被选中查看详情。
7. IF 某个 Archive_Scroll 展示的 Archive_Record 的 event_id 尚未在 Played_Ledger 中（仍在 Pending_Batch 或 Director_Queue 中），THEN THE Archive_Room SHALL 在该卷轴上显示"待播送 / Awaiting playback"标记，且不显示焚毁标记。
8. WHEN 用户点击 Archive_Room 中的某个 Archive_Scroll，THE Hearth_App SHALL 按 Requirement 14.1 至 14.4 打开 Provenance_Drawer，显示存储的原值，缺失字段按 Requirement 14.8 显示为"未提供 / Not provided"。
9. IF 当前筛选组合的结果数量为 0，THEN THE Archive_Room SHALL 显示说明当前筛选条件下没有档案的空状态提示，并保留当前筛选选项不变。
10. WHEN 用户切换 I18n_Module 的语言，THE Archive_Room SHALL 将筛选选项标签、空状态提示、待播送标记与焚毁标记切换为所选语言，并保持当前筛选选项与列表内容不变。

### Requirement 16: Dock 与小屋记事

**User Story:** 作为用户，我想通过底部 Dock 快速打开番茄钟、档案室、事件日志和回放演示，以便不打断小屋画面地操作。

#### Acceptance Criteria

1. THE Dock SHALL 在 Main_Hearth_Room 与 Archive_Room 两个场景中始终显示于界面底部，并提供"专注计时"、"研究档案"、"小屋记事"、"▶ 回放事件"四个按钮，按钮文案由 I18n_Module 按当前语言显示。
2. WHEN 用户点击"小屋记事"按钮，THE Hearth_App SHALL 切换 Event_Log 面板的显示与隐藏状态，且不改变当前场景、Pomodoro_Timer 状态与 Director_Queue 的播放进度。
3. WHILE Event_Log 面板处于显示状态，THE Event_Log SHALL 按接收时间倒序列出全部事件条目（去重后）与系统条目（"无法解析"、持久化失败、回放结果摘要），接收时间相同的条目按接收顺序后到者在前；事件条目显示精确到秒的本地时间 timestamp、EventType、Data_Source 标签（LIVE / REPLAY / TEST）与 event_id，系统条目显示接收时间与条目类型；新条目在产生后 1 秒内出现在列表顶部。
4. IF 用户点击 Event_Log 中不带 ResearchArtifact 的条目，THEN THE Hearth_App SHALL 不打开 Provenance_Drawer 且界面状态不变；这类条目不显示可点击标识。带 ResearchArtifact 的事件条目按 Requirement 14.2 打开 Provenance_Drawer。
5. WHEN 用户点击"专注计时"按钮，THE Hearth_App SHALL 切换 Pomodoro_HUD 的显示与隐藏状态，且不启动、暂停或重置 Pomodoro_Timer。
6. WHEN 用户点击"研究档案"按钮，THE Scene_Manager SHALL 按 Requirement 1.3 与 1.6 将当前场景切换到 Archive_Room，当前已处于 Archive_Room 时场景保持不变。
7. IF Event_Log 面板处于显示状态且尚无任何条目，THEN THE Event_Log SHALL 显示一条由 I18n_Module 提供、说明尚未收到事件的空状态提示，且不显示任何占位日志条目。
8. WHEN 页面重新加载，THE Event_Log SHALL 由 Archive_Store 中恢复的 Archive_Record 重建事件条目，并从 Local_Persistence 恢复已成功保存的系统条目。

### Requirement 17: 纵向切片验收（专注期拒稿一幕）

**User Story:** 作为评审，我想完整走通"专注时收到拒稿 → 刷新 → 休息时演出一次 → 档案可查"的一幕，以便验证缓冲、持久化、FIFO 与真实性原则协同工作。

#### Acceptance Criteria

1. WHILE Focus_Quiet_Toggle 开启且 Pomodoro_Timer 处于 Focus 模式且 Connection_Mode 为 TEST，WHEN 用户选择 Test_Scenario"专注期拒稿 / Focus rejection"并点击"▶ 回放事件"，使 Test_Adapter 发出一条 Data_Source 为 `test` 的 `review.rejected` 事件，THE Hearth_App SHALL 把该事件写入 Archive_Store 与 Pending_Batch 各恰好一条记录（以 event_id 标识），在 1 秒内显示 Chimney_Spark，不为该事件启动 Director_Queue 演出、不切换场景、不弹出遮挡主场景的通知。
2. WHEN 上述场景下页面在 Pomodoro_Timer 仍处于 Focus 模式时被刷新，THE Hearth_App SHALL 从 Local_Persistence 恢复以下状态：Pomodoro_Timer 仍为 Focus 模式；该事件在 Archive_Store 中恰好一条记录；该事件在 Pending_Batch 中恰好一条记录；Played_Ledger 中没有该 event_id；Chimney_Spark 继续显示；Director_Queue 不播放该事件。
3. WHEN 刷新后 Pomodoro_Timer 进入 Release_Phase 且当前场景为 Main_Hearth_Room，THE Director_Queue SHALL 在 3 秒内开始播放该 `review.rejected` 事件并只播放一次，演出中 Penguin_Agent 把手稿扔进壁炉并触发 Burn_Effect。
4. WHEN 该演出完成后页面再次被刷新，THE Director_Queue SHALL 在 Pomodoro_Timer 处于任一模式时都不再播放该事件，Played_Ledger 仍包含该 event_id。
5. WHEN 该演出完成后用户在 Archive_Room 中打开该事件 Artifact_Key 对应的 Archive_Scroll，THE Provenance_Drawer SHALL 逐字显示与事件载荷一致的 title、summary、source_url 与 verdict_reason，并显示 verdict 为拒稿与 TEST 标签；此时 Archive_Room 只为该 Artifact_Key 显示一个 Archive_Scroll，且该卷轴显示焚毁标记。
6. THE Hearth_App SHALL 为该纵向切片提供一套可在命令行一次性执行（非 watch 模式）、不依赖 LIVE 后端网络连接的自动化测试，测试通过从 Local_Persistence 重新初始化应用来模拟页面刷新，覆盖 Requirement 17.1 至 17.9 的状态变化，任一断言失败时测试命令以非零退出码结束。
7. WHEN 刷新后 Pomodoro_Timer 进入 Release_Phase，THE Hearth_App SHALL 把该事件从 Pending_Batch 移入持久化的 Director_Queue，Pending_Batch 变为空后 1 秒内隐藏 Chimney_Spark；WHEN 该事件的演出完成，THE Hearth_App SHALL 把该 event_id 写入 Played_Ledger 与 Local_Persistence 并把该事件从 Director_Queue 移除，Burn_Effect 结束后 Archive_Store 中该事件的 Archive_Record 保持不变。
8. IF 页面刷新后 Test_Adapter 再次发出 event_id 相同的 `review.rejected` 事件，THEN THE Event_Ingest SHALL 丢弃该重复事件，Archive_Store、Pending_Batch 与 Director_Queue 中不新增记录，Director_Queue 也不额外播放。
9. IF 页面在该事件演出开始后、完成前被刷新，THEN THE Hearth_App SHALL 使该事件仍位于持久化 Director_Queue 的队首、不在 Pending_Batch 中、不在 Played_Ledger 中，Chimney_Spark 不显示；THE Director_Queue SHALL 在 Hearth_App 下一次处于 Playable_State 时从头完整播放该事件一次。
