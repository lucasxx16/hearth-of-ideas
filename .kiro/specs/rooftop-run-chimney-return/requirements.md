# Requirements Document：小肥鱼的屋顶跑酷与烟囱返场（Kiroween #22）

## Introduction

在《思想壁炉》主厅之上加一个可试玩切片：小肥鱼收到 `research.started` 后从壁炉出发，玩家可以陪她在屋顶上跑一段；本轮研究结束的事件到了，她从自家烟囱回来，从倒过来的主厅壁炉里倒栽葱掉出来，屋子跟着她转回正。研究被确实中断时，改由 🗿 把她"请"回家。

接入基线是哈基米总装版（`01-Kiro源码/hearth-of-ideas-mvp`，本工作区为其副本），沿用 `hearth-of-ideas-web-prototype` 的事件契约、Director_Queue、Pending_Batch、Data_Source 标注与"绝对真实性原则"。旧资料与本任务书冲突时以本任务书为准。

本轮范围：一套屋顶、一条固定路线、两种返程、TEST 演示。DeepSeek 选部件排路线是下一步，本轮只保留数据格式和本地可跳通校验接口。

## Glossary

- **Excursion（出门）**：小肥鱼因 `research.started` 离开主厅、直到返程演出开始前的这段时间。状态 `out`（在屋顶上）或 `homing`（返程中，主厅演出尚未开始）。
- **Terminal_Event（结束事件）**：一轮研究的结束事件：`research.completed`、`research.empty`、`research.unknown`、`research.failed`、`research.blocked`。
- **Normal_Return（正常返程）**：落上平台 → 前方接成回家路线 → 钻进自家烟囱 → 主厅倒栽葱落地 → 屋子转正。
- **Interrupted_Return（中断返程）**：🗿 出现 → 砸在平台上 → 小肥鱼眼冒金星、脚下一空 → 直接掉进烟囱 → 同一段主厅倒栽葱。
- **Rooftop_View（屋顶画面）**：跑酷画面，覆盖主厅；只在 Rooftop_Active 时显示。
- **Rooftop_Active**：Excursion 存在、当前场景为主客厅且不在转场中、番茄钟不处于 Focus、当前演出不是只能在屋里看的演出（`review.*`、`compliance.*`）。
- **Autopilot（自动跑）**：用与玩家相同的物理逐步模拟、按候选动作求解每一段跳跃的控制器。
- **Return_Deadline**：返程等待上限，到期后引擎自己结束 homing，保证演出队列不会因渲染层没回调而卡住。
- **Calm_Variant（不翻屏版本）**：减弱动态效果或专注期使用的返程画面：房间不旋转、不震屏，只换姿态与淡入淡出。

## Requirements

### Requirement 1：从主厅出发

**User Story：** 作为用户，我希望小肥鱼出门检索时我能看到她从壁炉出发、上到屋顶，而专注时完全不被打扰。

#### Acceptance Criteria

1. WHEN Director_Queue 完成一条 `research.started` 演出（沿用 `fish.leaving`）且当前没有 Excursion，THE Engine SHALL 创建 `out` 状态的 Excursion，并记录该事件的 Data_Source。
2. THE Engine SHALL 只在 Director_Queue 实际演出 `research.started` 时创建 Excursion；Focus 且静默开关开启时事件照旧进入 Pending_Batch，不切画面（沿用 Requirement 11）。
3. WHILE 番茄钟处于 Focus，THE UI SHALL 不显示 Rooftop_View（无论静默开关如何）；离开 Focus 后若 Excursion 仍在，THE UI SHALL 恢复显示。
4. WHEN Rooftop_View 首次出现，THE UI SHALL 用约 650 ms 的"镜头随她上烟囱"转场（主厅下移、屋顶从上方落入）；减弱动态效果时改为 ≤250 ms 交叉淡化。
5. WHILE Excursion 存在，THE Main_Hearth_Room SHALL 不绘制小肥鱼（她不在屋里）。
6. WHEN 用户切换 Connection_Mode（不含重复选择同一模式与 LIVE 断线重连），THE Engine SHALL 安静结束 Excursion，小肥鱼回到默认待机，不演返程。

### Requirement 2：默认自己跑，玩家可接手

**User Story：** 作为用户，我想不玩时看她自己跑，想玩时随时接手，失手了也没关系。

#### Acceptance Criteria

1. WHEN Rooftop_View 出现，THE Autopilot SHALL 控制小肥鱼沿固定路线奔跑、跳跃、冲刺。
2. WHEN 用户按下任一游戏键（←→/AD、↑/W/空格/Z、Shift/X、↓/S）或点击"接手"，THE Rooftop SHALL 把控制权交给玩家；HUD 显示当前是谁在跑。
3. WHILE 玩家控制，IF 连续 4 秒没有任何按键，THEN THE Rooftop SHALL 把控制权交还 Autopilot；也可以点"交还"立即交还。
4. WHEN 小肥鱼掉出屏幕下方，THE Rooftop SHALL 在最近一次站过的平台上复位，不计分、不惩罚。
5. THE Rooftop SHALL 不向引擎或后端发送任何与玩家操作有关的数据；失手、复位、不玩都不改变研究事件、档案或队列。
6. WHILE 玩家尚未接手，IF 焦点在按钮上时按下空格，THEN THE Rooftop SHALL 不拦截（让键盘用户正常操作 Dock）；接手之后空格就是跳跃，并把焦点从按钮上移开，避免松开空格时误点按钮。焦点在下拉框里时一律不拦截。

### Requirement 3：手感

**User Story：** 作为玩家，我希望像 Poteto / Rooftop Reset 那样"往上爬、跳跃接冲刺"顺手。

#### Acceptance Criteria

1. THE Physics SHALL 以 1/120 s 固定步长推进，与渲染帧率无关。
2. THE Physics SHALL 支持：土狼时间（离开平台后 ≈90 ms 内仍可起跳）、跳跃缓冲（落地前 ≈130 ms 内按下也算）、按住时长决定跳高（松开时上升速度减半）、顶点附近略减重力、下落重力大于上升重力、按↓快速下落。
3. THE Physics SHALL 提供水平冲刺：约 150 ms、期间不受重力；每次离地只能冲刺一次，落地恢复。
4. THE Physics SHALL 使用单向平台：只在下落时从上方落到平台顶面才着陆，从下方穿过。
5. THE Rooftop SHALL 使用本项目自己的像素风：低分辨率画布按整数倍放大、最近邻采样；小肥鱼保留铁锅、蓝发、鳍耳、紫金星袍、条纹袜与靴子。

### Requirement 4：固定路线与本地可跳通校验

**User Story：** 作为开发者，我需要一条能跑通的固定路线，并为以后让 DeepSeek 排路线留下校验入口。

#### Acceptance Criteria

1. THE Route SHALL 由预制部件（屋脊、烟囱、木板、塔顶、自家屋顶与烟囱）组成，一圈首尾同高、可无限循环。
2. THE Route_Validator SHALL 用 Autopilot 在无界面环境中逐段模拟，报告每一段是否跳通；固定路线的每一段都必须跳通（单元测试）。
3. FOR ALL 路线中的平台，从该平台接上回家路线后，THE Route_Validator SHALL 能跳通到自家烟囱（单元测试）。
4. 下一步（本轮不实现）：每关开始前请 DeepSeek API 从预制部件中挑选并排路线；本地校验不通过或超时则使用固定路线。

### Requirement 5：正常返程

**User Story：** 作为用户，我想在一轮研究结束时看到她回家，并且这一拍要做顺。

#### Acceptance Criteria

1. THE Engine SHALL 把 `research.completed`、`research.empty`、`research.unknown` 归为 Normal_Return，把 `research.failed`、`research.blocked` 归为 Interrupted_Return；映射集中在一张表里。
2. WHEN Excursion 为 `out` 且队首是 Terminal_Event 且处于 Playable_State，THE Engine SHALL 不开始该演出，而是把 Excursion 置为 `homing` 并设置 Return_Deadline（正常 16 s、中断 10 s）。
3. WHEN 进入 homing，THE Rooftop SHALL 等小肥鱼落上平台（最多 2.5 s，超时由 Autopilot 接管着陆），再把前方平台换成通往自家烟囱的固定路线，由 Autopilot 跑完并钻进烟囱。
4. WHEN 小肥鱼钻进烟囱（或 Return_Deadline 到期），THE Engine SHALL 结束 Excursion，给队首条目标记 `returnBefore`，并在可播放时立即开始该条演出。
5. WHEN 演出带 `returnBefore`，THE Script SHALL 以约 3600 ms 的 `fish.chimney_return` 开头：主厅倒置 180° → 她从壁炉头朝下冲出 → 铁锅先着地（震屏、铛）→ 扶锅 → 镜头跟着她转 180°、屋子回正 → 落地 → 结尾小动作 → 跳回待机位；之后接该事件原有的诚实演出（`research.completed` 带手稿，其余空手）。
6. WHERE 减弱动态效果开启或番茄钟处于 Focus，THE UI SHALL 使用 Calm_Variant：同样的节拍，但不旋转、不缩放、不震屏整屏。
7. WHEN Terminal_Event 在没有 Excursion 时演出，THE Script SHALL 保留原有的烟囱入场（已认可的旧出场不替换）。

### Requirement 6：中断返程

**User Story：** 作为用户，研究确实中断时我想看到 🗿 把她请回家，但不希望短暂掉线就提前收工。

#### Acceptance Criteria

1. WHEN homing 的类型为 Interrupted_Return，THE Rooftop SHALL 在她落上平台后播放：🗿 出现并说「小肥鱼……有点吵……」→ 停半拍 → 🗿 咚地砸在平台上（震屏）→ 她眼冒金星、脚下一空 → 镜头跟着她下坠 → 直接掉进自家烟囱，然后接 Requirement 5.5 的同一段主厅演出。
2. THE 🗿 SHALL 只表示"研究确实中断"的演出，不出现在文案里作为原因；主厅里随后的诚实演出仍按事件类型（失败 / 被拦截）显示。
3. `system.disconnected` 与 LIVE 断线、重连 SHALL NOT 结束或改变 Excursion；屋顶 HUD 只提示"连接中断，她先接着跑"。

### Requirement 7：真实性与队列安全

#### Acceptance Criteria

1. THE Rooftop HUD 与主厅气泡 SHALL 显示所演事件的 Data_Source（LIVE / REPLAY / TEST）；历史事件始终标 REPLAY。
2. WHEN Terminal_Event 为 `research.empty`，THE Fish SHALL 空手回来（没有手稿道具）。
3. THE Director_Queue SHALL 保持 FIFO 与至多一次（跨刷新）；返程等待期间队首不出队、不跳过。
4. IF 渲染层始终没有回调，THEN Return_Deadline SHALL 让队列继续前进。
5. WHILE Excursion 为 `out`，IF 队首是 `review.*` 或 `compliance.*`，THEN THE UI SHALL 暂时切回主厅演完这一条，再回到屋顶（不在看不见的地方消耗演出）。
6. Excursion 不持久化；刷新后小肥鱼在屋里，后续 Terminal_Event 走原有入场。

### Requirement 8：试玩演示

#### Acceptance Criteria

1. THE TEST 来源 SHALL 提供三个场景：屋顶·带回成果（started → progress → completed → 审稿收录）、屋顶·空手回来（… → empty）、屋顶·研究中断（… → failed），事件间隔足够长，可以接手玩一段。
2. THE 屋顶场景 SHALL 每次播放生成新的 event_id，可以反复演示；标题与摘要带"测试样例 / Test sample"。
3. 真实 REPLAY 快照只有一条 `research.completed`、没有 `research.started`，SHALL NOT 为了演示屋顶而补造历史开始事件。
