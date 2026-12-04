# Design Document：思想壁炉 Web 原型（hearth-of-ideas-web-prototype）

## Overview

本设计对应 `requirements.md` 的 17 项需求，目标是在浏览器中跑通一间由真实事件驱动的像素小屋：壁炉主客厅（Main_Hearth_Room）与树洞档案室（Archive_Room）两个场景、五个角色、FIFO 演出队列（Director_Queue）、番茄钟静默缓冲（Pending_Batch）、来源可追溯的档案与详情抽屉（Provenance_Drawer），以及中英双语界面。本轮验收的核心是 Requirement 17 的纵向切片：专注期收到拒稿 → 刷新 → 休息时只演一次 → 档案室仍可查到原文与拒稿理由。

设计遵循三条主线：

1. **逻辑与渲染分离。** `src/engine/` 是不依赖 React 和 DOM 的纯 TypeScript 状态机。时钟、定时器、存储、EventSource 与 fetch 全部通过端口注入。纵向切片和全部属性测试都在 Node 中确定性运行；"刷新页面"用"丢弃引擎实例，再用同一份假存储新建引擎"来模拟。
2. **真实性优先于效果。** 演出是否完成由引擎按脚本时长判定，不等待动画回调。Burn_Effect 只存在于渲染层，引擎中没有任何删除或修改 Archive_Record 的代码路径。角色只使用确实描绘该动作的帧；缺少对应美术的动作显示占位，不借用其他素材冒充。
3. **按素材的真实交付形态建模。** 起步包里是整张房间底图、精灵图集（atlas）和骨骼拆件（rig），不是"一个状态一个文件"。设计引入 Asset_Source（文件）与 State_Binding（某角色状态如何使用文件）两层模型，并给出五个角色全部状态的绑定表。这与 Requirement 2 的字面表述有出入，见"需求待同步调整"一节。

### 素材核验结果

| 项目 | 结果 |
|---|---|
| `handoff-assets/Hearth22-Kiro-asset-starter-20261119.zip` 的 SHA-256 | `508a2b1c0208abd1fec9b527bb0c32164f0fb78eb8515712b4ddb7c15b9edc82`，与用户提供的值一致 |
| ZIP 条目 | 共 23 个，不含路径穿越（`../` 或绝对路径） |
| 已解压副本 | `handoff-assets/` 中已有解压副本，23 个文件与 ZIP 条目逐字节一致，没有多余文件；为避免覆盖，未重新解压 |
| `handoff-assets/asset-manifest.json` | 全部 21 条记录的 sha256、bytes、width/height 均与文件吻合 |
| 授权与发布限制 | README 说明这是私有起步包，不得整包发布到公开 GitHub；美术授权尚未复核；素材字节未改动 |
| 版本控制 | 工作区当前不是 git 仓库 |

`requirements.md` 引言中"`handoff-assets/` 只有一个未同步完成的文件、不可使用"的描述已经过时，见"需求待同步调整"第 0 项。

### 关键设计决策

| # | 决策 | 理由 | 放弃的备选 |
|---|---|---|---|
| D1 | 动画库使用 `motion` 包（Framer Motion 的更名后继），从 `motion/react` 导入 | 同一团队维护、API 兼容，`framer-motion` 已不再是推荐导入路径 | 继续用 `framer-motion`：可用，但新项目没有理由选旧包名 |
| D2 | 引擎为框架无关的纯 TS 模块，React 通过 `useSyncExternalStore` 订阅快照 | 纵向切片与属性测试不依赖 DOM；刷新可用"重建引擎"模拟；不增加状态库依赖 | Zustand/Redux：会把业务逻辑和 React 生命周期绑在一起，测试刷新语义更难 |
| D3 | 演出完成由引擎按 `max(脚本自然时长, 最短演出时长)` 判定 | 动画失败或标签页后台节流都不会让队列卡住；FIFO 与"至多一次"可在假时钟下验证 | 等待动画 `onComplete`：渲染异常时队列会永久挂起 |
| D4 | 持久化使用同步的 `localStorage`，带版本化键与 schema 号 | 同步写入天然满足"先写档案再分发"（8.1）和"先写 Played_Ledger 再播下一条"（9.3）的顺序要求 | IndexedDB：容量大，但异步写入需要额外的事务编排；本轮数据量小 |
| D5 | 素材模型分为 Asset_Source 与 State_Binding，并执行"诚实描绘规则" | 图集与骨骼拆件天然被多个状态共享；规则保证只用真正描绘该动作的帧 | 每状态一个文件：需要重新切图或复制文件，与交付形态不符 |
| D6 | 前景遮挡（壁炉台、红椅、窗棂）用同一张底图经 CSS `clip-path` 多边形重绘 | README 要求遮罩分层且不新增像素；同源裁切保证像素对齐 | 另行绘制遮罩层：等于生成新美术，违反 Requirement 2.4 |
| D7 | LIVE 适配器在出错时主动关闭原生 EventSource，自行按 5/10/20/40/60 秒退避重连；心跳必须以具名 SSE 事件发送 | 原生自动重连的间隔不可控；SSE 注释行（`: ping`）不会派发给页面，前端看不到 | 依赖原生重连：无法满足 6.8 的退避序列 |
| D8 | 启动连接模式默认为 null，即 IDLE / No source，不持久化；不自动联网、不自动播放，也不自动进入回放。LIVE 必须由用户明确选择；REPLAY 只在用户主动选择或打开 REPLAY 时才对同源快照做预检（启动时不预检），预检有效后才进入；TEST 仅供开发者显式选择且不持久化。 | 首次启动恢复本地归档、缓冲队列、演出队列、已播放账本及番茄钟状态，然后保持 IDLE 静默。 | 默认 IDLE；不得自动降级、回退或升级为 TEST/LIVE/REPLAY。无真实来源时不造数据、不自动连接。 |
| D9 | `public/assets/` 由 `npm run assets:sync` 从 `handoff-assets/` 按 sha256 校验后复制，素材二进制与 `handoff-assets/` 全部 git 忽略 | README 禁止公开发布、授权未复核；校验失败的文件不复制，前端显示占位 | 直接把素材提交进仓库：违反 README |
| D10 | 小肥龙的长动作序列只在进入档案室后懒加载，且整段全部帧加载成功才播放 | README 要求按需加载并核对不跳帧；缺帧时宁可显示动作占位 | 边加载边播：可能跳帧 |

### 调研结论

- **Motion 包名。** Framer Motion 已更名为 Motion，npm 包名从 `framer-motion` 改为 `motion`，React 中推荐从 `motion/react` 导入，API 兼容；Motion for React 要求 React 18.2 及以上，因此锁定 `react@^18.2`。来源：[Motion 安装文档](https://motion.dev/docs/react-installation)、[升级指南](https://www.framer.com/motion/guide-upgrade/)。
- **SSE 心跳可见性。** 按 HTML 标准的事件流解析规则，以冒号开头的行是注释，解析器直接忽略，不会派发任何事件。因此 `: ping` 这类注释心跳只能维持 TCP 连接，前端的 30 秒静默检测看不到它。心跳必须以具名事件（如 `event: heartbeat`）或普通 `data:` 消息发送。来源：[HTML Standard: Event stream interpretation](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation)、[MDN: Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)。
- **跨域 EventSource。** 从 `localhost` 或其他源订阅 `https://bluefatfish.co.uk` 需要后端返回 CORS 响应头；浏览器在 `onerror` 中不暴露失败原因。后端是否已配置未知，列入待确认问题。
- **属性测试库。** fast-check 可直接在 Vitest 中使用，无需专门集成；`numRuns` 可在单次断言或全局配置中设置。来源：[fast-check 文档](https://fast-check.dev/)、[全局配置](https://fast-check.dev/docs/configuration/global-settings/)。

## Architecture

### 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 构建 | Vite + TypeScript（`strict`） | `public/` 目录原样提供静态文件 |
| UI | React 18 | 函数组件 + `useSyncExternalStore` |
| 样式 | TailwindCSS | 羊皮纸 HUD、Dock、抽屉等 |
| 动画 | `motion`（`motion/react`）+ Canvas 2D | `motion` 负责 HUD、转场、道具飞行与 CSS 姿态动作；Canvas 负责粒子、雨、帧序列播放 |
| 测试 | Vitest（`vitest --run`）、fast-check、@testing-library/react、jsdom | 属性测试每条至少 100 次迭代 |
| 脚本 | Node 内置 `crypto` 与 `fs` | `assets:sync`，不引入额外依赖 |

### 目录结构

```text
hearth-of-ideas-mvp/
├─ .kiro/specs/hearth-of-ideas-web-prototype/   # spec 文档（提交到仓库）
├─ handoff-assets/                              # 私有素材起步包（git 忽略，只读）
├─ public/
│  ├─ assets/                                   # 由 assets:sync 生成（git 忽略）
│  └─ replay/snapshot.json                      # 可选：真实历史快照（本轮不提供）
├─ scripts/assets-sync.mjs
├─ src/
│  ├─ main.tsx                                  # 首屏渲染前确定语言、创建引擎
│  ├─ App.tsx
│  ├─ engine/
│  │  ├─ types.ts
│  │  ├─ ports.ts                               # Clock / Scheduler / KeyValueStorage / EventSourceLike / FetchText / Logger
│  │  ├─ contract/{parser.ts, printer.ts, iso-time.ts}
│  │  ├─ ingest.ts
│  │  ├─ archive/{archive-store.ts, archive-query.ts}
│  │  ├─ pending-batch.ts
│  │  ├─ director/{director-queue.ts, played-ledger.ts, playable.ts}
│  │  ├─ pomodoro.ts
│  │  ├─ scene-manager.ts
│  │  ├─ characters/{states.ts, scripts.ts, board.ts, fox.ts, dragon.ts}
│  │  ├─ adapters/{live-adapter.ts, replay-adapter.ts, test-adapter.ts, backoff.ts, emitter.ts}
│  │  ├─ test-data/{flows.ts, scenarios.ts}
│  │  ├─ event-log.ts
│  │  ├─ status-notice.ts
│  │  ├─ persistence/{keys.ts, persistence.ts, memory-storage.ts}
│  │  ├─ provenance/{provenance-view.ts, license-badge.ts, source-url.ts}
│  │  └─ engine.ts                              # 组合根 createHearthEngine(deps)
│  ├─ assets/
│  │  ├─ asset-sources.ts                       # Asset_Source 登记
│  │  ├─ state-bindings.ts                      # State_Binding 与场景图层挂载位（即 Asset_Manifest）
│  │  ├─ layout.ts                              # 房间坐标：热点、锚点、遮挡多边形（待校准）
│  │  ├─ manifest-validate.ts
│  │  ├─ loader.ts                              # 加载、10 秒超时、尺寸校验、描述文件解析
│  │  └─ resolve.ts                             # 绑定 + 加载状态 → 渲染指令
│  ├─ i18n/{messages.zh-CN.ts, messages.en.ts, i18n.ts, I18nProvider.tsx}
│  ├─ react/{EngineProvider.tsx, useEngine.ts}
│  └─ components/
│     ├─ scene/                                 # 双场景、图层、角色、VFX、热点
│     └─ hud/                                   # 顶栏、番茄钟、Dock、日志、抽屉、档案目录、面板
└─ tests/{properties, unit, components, integration}/
```

### 依赖规则

- `engine/` 不导入 React，不访问 `window`、`document`、`localStorage`、`EventSource`；需要的能力全部来自 `ports.ts` 中的接口。
- `engine/` 只输出文案键（MessageKey），不输出已翻译文本；翻译由 `i18n/` 完成。语言因此不进入引擎状态，切换语言不会触发任何引擎变化（Requirement 3.4）。
- `assets/` 只导出数据与纯函数；`loader.ts` 的 `Image`/`fetch` 通过参数注入。
- `components/` 只通过 `useEngine` 读取快照、调用引擎命令，不直接读写存储。

### 模块关系

```mermaid
flowchart LR
  subgraph Adapters["engine/adapters"]
    LA["Live_Adapter<br/>EventSource"]
    RA["Replay_Adapter<br/>public/replay/snapshot.json"]
    TA["Test_Adapter<br/>内置测试样例"]
  end
  LA -->|"原始数据 + live"| EP["Event_Parser"]
  RA -->|"原始数据 + replay/test"| EP
  TA -->|"原始数据 + test"| EP
  EP -->|"解析失败"| LOG["Event_Log 系统条目"]
  EP -->|"AgentEvent"| IN["Event_Ingest"]
  IN -->|"1. 去重并先写"| AS[("Archive_Store")]
  IN -->|"2. 路由"| RT{"事件类型与番茄钟状态"}
  RT -->|"Focus 且静默开关开启"| PB["Pending_Batch"]
  RT -->|"其他"| DQ["Director_Queue"]
  RT -->|"system.disconnected"| CONN["连接状态（只记录）"]
  PB -->|"进入 Release_Phase 或关闭开关"| DQ
  PM["Pomodoro_Timer"] --> RT
  PM --> PB
  SM["Scene_Manager"] --> PL{"Playable_State"}
  PM --> PL
  PL --> DQ
  DQ -->|"当前演出脚本"| CSM["Character_State_Machine"]
  DQ -->|"完成"| LED[("Played_Ledger")]
  LA -->|"连接状态"| FOX["Fox_Guard 姿态"]
  AS --> AQ["archive-query<br/>卷轴、筛选、书架绑定"]
  AS --> LOG
  CSM --> SCENE["components/scene"]
  FOX --> SCENE
  AQ --> HUD["components/hud"]
  LOG --> HUD
  AS -.->|"同步写入"| LS[("localStorage")]
  PB -.-> LS
  DQ -.-> LS
  LED -.-> LS
  PM -.-> LS
```

### 运行时组合

`createHearthEngine(deps)` 是唯一组合根，由 `main.tsx` 注入实现。启动先恢复已持久化的 Archive_Store、Pending_Batch、Director_Queue、Played_Ledger 与番茄钟状态，然后设置 `connection.mode = null`（IDLE / No source）并显示主屋。连接模式不持久化；IDLE 不创建 adapter、不发任何网络请求（包括同源快照预检）、跳过 director.evaluate，也不播放队列。用户显式选择 LIVE、预检有效的 REPLAY 或开发 TEST 后才启动对应 adapter 并按既定规则处理队列。保留所有已有真实来源与事件，不将 LIVE 失败或空结果回退成 TEST。

```ts
// src/engine/ports.ts
export interface Clock { now(): number }                       // epoch 毫秒
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}
export interface KeyValueStorage {                             // setItem 可能抛出（配额、隐私模式）
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export interface EventSourceLike {
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  addEventListener(type: string, listener: (e: { data: string }) => void): void;
  close(): void;
}
export type EventSourceFactory = (url: string) => EventSourceLike;
export type FetchText = (url: string) =>
  Promise<{ ok: true; text: string } | { ok: false; status?: number }>;
export interface Logger { warn(message: string, ...detail: unknown[]): void }

export interface EngineDeps {
  clock: Clock;
  scheduler: Scheduler;
  storage: KeyValueStorage | null;     // null 表示 localStorage 不可用
  eventSourceFactory: EventSourceFactory;
  fetchText: FetchText;
  logger: Logger;
  config?: Partial<EngineConfig>;
}
export interface EngineConfig {
  liveUrl: string;                     // 默认 https://bluefatfish.co.uk/api/events/stream
  minPerformanceMs: number;            // 默认 2000，合法范围 500–10000
  replayIntervalMs: number;            // 1000
  transitionMs: number;                // 950；开发模式可用 ?transitionMs= 临时覆盖
  silenceTimeoutMs: number;            // 30000
  openTimeoutMs: number;               // 30000
  backoffSeconds: readonly number[];   // [5, 10, 20, 40, 60]
  directorStartDelayMs: number;        // 250，合并同一时刻的多个触发
}
```

### 事件主流程

```mermaid
sequenceDiagram
  participant A as Adapter
  participant P as Event_Parser
  participant I as Event_Ingest
  participant S as Archive_Store
  participant L as localStorage
  participant B as Pending_Batch
  participant Q as Director_Queue
  A->>P: 原始数据 + Data_Source
  alt 解析失败
    P-->>I: ParseError
    I->>L: 写入系统条目"无法解析"
  else 解析成功
    P-->>I: AgentEvent
    I->>S: event_id 已存在？
    alt 重复
      I-->>A: duplicate（丢弃）
    else 新事件
      I->>S: 追加 Archive_Record（seq 递增）
      S->>L: 同步写入 hearth.v1.archive
      alt system.disconnected
        I-->>I: 只记录，不入缓冲或队列
      else Focus 且静默开关开启
        I->>B: 追加
        B->>L: 写入 hearth.v1.pending
      else 其他
        I->>Q: 入队（跳过已演出或已在队列）
        Q->>L: 写入 hearth.v1.queue
      end
    end
  end
```

### Director_Queue 状态

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Waiting: 入队，但不处于 Playable_State
  Idle --> Playing: 入队且处于 Playable_State（250 ms 后开始）
  Waiting --> Playing: 进入 Playable_State（250 ms 后开始，上限 1000 ms）
  Playing --> Completing: 经过 max(脚本时长, 最短演出时长)
  Completing --> Playing: 写 Played_Ledger、队首出队并持久化；队列非空且可播放
  Completing --> Waiting: 队列非空但不可播放
  Completing --> Idle: 队列为空，角色回到默认状态
```

队首在"Playing"期间不出队。页面在演出中途刷新时，该事件仍在持久化队列的队首且不在 Played_Ledger 中，下次可播放时从头完整播放（Requirement 9.8、17.9）。场景切换或番茄钟进入 Focus 不会中断正在播放的演出，只阻止下一条开始（Requirement 1.9、9.10）。

### Live_Adapter 状态

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Connecting: 选择 LIVE（1 秒内创建 EventSource）
  Connecting --> Connected: onopen
  Connecting --> Disconnected: onerror 或 30 秒内未 onopen / 发出 1 条 system.disconnected
  Connected --> Disconnected: onerror 或 30 秒无心跳与事件 / 发出 1 条 system.disconnected
  Disconnected --> Disconnected: 退避到期重连失败（不再发事件）
  Disconnected --> Connected: 重连 onopen / 退避重置为 5 秒
  Connecting --> Off: 切换到 REPLAY、TEST 或 IDLE（setConnectionMode(null)）
  Connected --> Off: 切换到 REPLAY、TEST 或 IDLE（setConnectionMode(null)）
  Disconnected --> Off: 切换到 REPLAY、TEST 或 IDLE（setConnectionMode(null)）/ 停止全部重连
```

"Disconnected"内部用 `attemptInFlight` 区分"断线"与"重连中"，供连接面板显示（Requirement 6.6）。Fox_Guard 在整个 Disconnected 期间保持挡炉，包括重连尝试进行中，避免闪烁。

### Pomodoro_Timer 状态

```mermaid
stateDiagram-v2
  [*] --> Idle: 无记录、记录损坏或休息已过期
  [*] --> Focus: 恢复未过期的 Focus
  [*] --> ShortBreak: 恢复未过期的 Short_Break，或 Focus 已过期（从 05:00 重新开始）
  [*] --> LongBreak: 恢复未过期的 Long_Break
  Focus --> ShortBreak: 倒计时到 00:00（释放 Pending_Batch）
  ShortBreak --> Idle: 倒计时到 00:00
  LongBreak --> Idle: 倒计时到 00:00
  Focus --> Focus: 手动再次选择 Focus（重新计时，不释放）
  Focus --> ShortBreak: 手动选择（释放）
  Focus --> LongBreak: 手动选择（释放）
  Focus --> Idle: 手动选择（释放）
  Idle --> Focus: 手动选择
  ShortBreak --> Focus: 手动选择
  LongBreak --> Focus: 手动选择
```

## Components and Interfaces

### 1. 事件契约：Event_Parser 与 Event_Printer（`engine/contract/`）

```ts
export type ParseResult = { ok: true; event: AgentEvent } | { ok: false; error: ParseError };
export interface ParseError {
  path: string;              // 出错字段，如 'event_id'、'artifact.verdict'；JSON 整体非法时为 '$'
  reason: ParseErrorReason;
  rawPreview: string;        // 原始数据前 2000 个字符
}
export type ParseErrorReason =
  | 'invalid_json' | 'not_object' | 'missing' | 'wrong_type'
  | 'length_out_of_range' | 'not_iso8601_with_tz' | 'not_in_enum';

export function parseAgentEvent(raw: unknown): ParseResult;   // raw 可以是 JSON 字符串或已解析的值
export function printAgentEvent(event: AgentEvent): string;
export function toCanonicalJson(event: AgentEvent): object;   // 持久化时复用，固定键顺序
export function parseIsoInstant(text: string): number | null; // 带时区 ISO 8601 → epoch 毫秒
```

解析规则：

- 字符串输入先 `JSON.parse`，失败返回 `path: '$', reason: 'invalid_json'`；结果必须是普通对象（非数组、非 null）。
- `event_id`：字符串，`length` 在 1–128（按 JavaScript 字符串长度，即 UTF-16 码元计）。
- `type`：区分大小写地属于 16 种 EventType，原样保留，不做任何映射。
- `timestamp`：匹配 `YYYY-MM-DDTHH:mm[:ss[.f{1,9}]](Z|±HH:mm)`，并由 `parseIsoInstant` 自行校验月、日、时、分、秒范围，不依赖 `Date.parse` 的宽松行为（后端常见的 6 位微秒也能接受）。
- `message`：缺省或长度不超过 2000 的字符串。
- `artifact`：缺省或满足 Requirement 4.8 的对象；`source_url` 允许空字符串；`verdict` 属于 7 种取值；`license_source` 存在时属于 4 种取值；`is_replay` 必须是布尔值。
- 可选字段（`message`、`artifact`、`license_spdx`、`compliance_note`、`license_source`）的值为 `null` 时按缺省处理；值存在但类型错误时报错并给出字段名。这是对需求的解释，见"需求待同步调整"第 j 项。
- 契约外的额外字段直接丢弃，不进入结果对象。
- 只要有一个字段不合法就返回错误，不生成部分填充的 AgentEvent。

序列化规则：`printAgentEvent` 按固定键顺序输出，缺省的可选字段不出现在输出中（不输出 `""`、`null` 或默认值）。

### 2. Event_Ingest（`engine/ingest.ts`）

```ts
export type IngestOutcome =
  | { kind: 'stored'; record: ArchiveRecord; routedTo: 'pending' | 'queue' | 'record_only' }
  | { kind: 'duplicate'; eventId: string }
  | { kind: 'unparseable'; error: ParseError };

export interface EventIngest {
  ingestRaw(raw: unknown, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
  ingestParsed(event: AgentEvent, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
}
```

处理顺序：

1. 解析失败：追加"无法解析"系统条目（含原始数据前 2000 字符与接收时间），不触碰 Archive_Store、Pending_Batch、Director_Queue。
2. `event_id` 已在 Archive_Store：丢弃，保留首次写入的记录（Requirement 8.2）。
3. 创建 Archive_Record：`seq` 取全局递增计数器，`dataSource` 只取适配器给出的值，忽略载荷中的 `is_replay`（Requirement 5.4）。同步写入 `hearth.v1.archive`；写入失败时记录保留在内存中，设置 `archiveDirty`，并发出 Status_Notice 警告（Requirement 8.8）。
4. 路由（Requirement 11.1、11.7、11.8）：
   - `system.disconnected`：只记录。Fox_Guard 姿态由连接状态派生，不由该事件驱动，因此 TEST 或 REPLAY 数据集中的 `system.disconnected` 不会唤出小z狐（Requirement 12.19）。
   - `event_id` 已在 Played_Ledger：只记录（防御性分支，正常不会出现）。
   - Pomodoro 为 Focus 且 Focus_Quiet_Toggle 开启：追加到 Pending_Batch。
   - 其他：追加到 Director_Queue。

Event_Log 的事件条目不单独存储，直接由 Archive_Store 派生，因此重复事件不会产生日志条目，刷新后也能完整重建（Requirement 8.6、16.8）。

### 3. Archive_Store 与档案查询（`engine/archive/`）

`archive-store.ts` 只提供 `append(record)`、`has(eventId)`、`all()`、`restore(records)`，记录对象创建后 `Object.freeze`，不提供更新或删除接口。

`archive-query.ts` 全部是纯函数：

```ts
export function artifactKey(a: ResearchArtifact): ArtifactKey;          // `${run_id}\u0000${candidate_id}`
export function listScrolls(records: readonly ArchiveRecord[]): ArchiveScroll[];
export function filterScrolls(scrolls: readonly ArchiveScroll[], f: ScrollFilter): ArchiveScroll[];
export function historyOf(records: readonly ArchiveRecord[], key: ArtifactKey): ArchiveRecord[];
export function scrollMark(scroll: ArchiveScroll, played: ReadonlySet<string>): 'burned' | 'awaiting' | 'none';
export function shelfScrolls(scrolls: readonly ArchiveScroll[], played: ReadonlySet<string>): ArchiveScroll[];
export function deskScroll(scrolls: readonly ArchiveScroll[], played: ReadonlySet<string>): ArchiveScroll | null;

export interface ScrollFilter { verdict: Verdict | 'all'; source: DataSource | 'all' }
```

- `listScrolls`：只取带 artifact 的记录，按 Artifact_Key 分组；每组展示 `seq` 最大的记录。排序：`artifact.timestamp` 经 `parseIsoInstant` 换算后从新到旧；相同时按 `run_id`、再按 `candidate_id` 字典序；无法解析的 artifact 时间戳排在最后（Requirement 4.8 只要求它是字符串）。
- `filterScrolls`：verdict 与 source 条件取交集，判断依据都是展示记录（Requirement 15.3–15.5）。
- `historyOf`：同一 Artifact_Key 的全部记录，按 `seq` 升序（Requirement 14.4）。
- `scrollMark`：展示记录未在 Played_Ledger 中 → `awaiting`；已在 Played_Ledger 且 verdict 为 `rejected` → `burned`；其余 → `none`。两种标记互斥（Requirement 15.6、15.7）。
- `shelfScrolls`：verdict 为 `accepted` 且展示记录已演出的卷轴；`deskScroll`：展示记录已演出、`seq` 最大的卷轴（Requirement 14.11）。

### 4. Pending_Batch（`engine/pending-batch.ts`）

```ts
export interface PendingBatch {
  append(entry: PendingEntry): void;                                     // 写入 hearth.v1.pending
  release(played: ReadonlySet<string>, queued: ReadonlySet<string>): QueueEntry[];
  readonly entries: readonly PendingEntry[];
}
```

`release` 按 `record.seq` 升序取出 `event_id` 不在 Played_Ledger、不在队列中且不重复的事件，生成 QueueEntry，第一条标记 `introBefore: true`，然后清空缓冲。调用方先把结果写入队列并持久化，再持久化空缓冲。若两次写入之间页面崩溃，下次释放时队列去重会丢掉重复项，因此每个 event_id 只会进入队列一次（Requirement 11.6）。

释放触发点（Requirement 11.6、11.10）：

- Pomodoro 从 Focus 进入 Release_Phase：倒计时结束、手动切换、重新加载时 Focus 已过期。
- 重新加载后 Pomodoro 处于 Release_Phase 且缓冲非空。
- Focus 期间用户关闭 Focus_Quiet_Toggle。

Chimney_Spark 是派生值 `pending.length > 0`，渲染层在值变化后的下一帧显示或隐藏，满足 1 秒时限（Requirement 11.2）。

### 5. Director_Queue 与 Played_Ledger（`engine/director/`）

```ts
export interface QueueEntry { eventId: string; record: ArchiveRecord; introBefore: boolean }
export interface CurrentPerformance {
  eventId: string;
  record: ArchiveRecord;
  script: PerformanceScript;
  startedAt: number;
  durationMs: number;          // max(script.naturalDurationMs, effectiveMinDuration)
}
export interface DirectorQueue {
  enqueue(entries: readonly QueueEntry[]): void;    // 跳过 Played_Ledger 中或已在队列中的 event_id
  evaluate(): void;                                 // 空闲且 Playable 时，250 ms 后开始队首
  readonly queue: readonly QueueEntry[];
  readonly current: CurrentPerformance | null;
}
export function effectiveMinDuration(configured: number | undefined): number;  // 范围 [500, 10000] 外取 2000
export function isPlayable(s: { scene: SceneState; pomodoroMode: PomodoroMode; focusQuiet: boolean; connectionMode: ConnectionMode | null }): boolean; // connectionMode null 时始终 false
```

- isPlayable：仅当 connectionMode 非 null、scene 为 main、无转场，且不处于 Focus 静默时为 true。IDLE · No source 是安静的无来源状态，不自动播放持久化队列；用户明确选择 LIVE、有效 REPLAY 或开发环境 TEST 后才允许继续演出。转场期间不开始新演出，这是对 Playable_State 的收紧，见"需求待同步调整"第 h 项。
- 开始演出：`current` 指向队首，队首不出队；`script = scriptFor(record, { withIntro: entry.introBefore })`。
- 完成演出（由 Scheduler 在 `durationMs` 后触发，与场景和番茄钟无关）：先把 event_id 写入 Played_Ledger 并持久化，再把队首出队并持久化，然后重新 `evaluate()`（Requirement 9.3）。若两次写入之间崩溃，恢复时队列中已在 Played_Ledger 的条目会被过滤，保证至多演出一次。
- Played_Ledger 写入失败：event_id 仍保留在内存中的 Played_Ledger，本会话不再重复演出，并追加一条持久化失败系统条目（Requirement 9.11）。
- 恢复顺序（Requirement 9.7）：先恢复 Played_Ledger，再恢复队列并过滤已演出与重复的 event_id，最后才允许 `evaluate()`。

### 6. Pomodoro_Timer（`engine/pomodoro.ts`）

```ts
export type PomodoroMode = 'focus' | 'short_break' | 'long_break' | 'idle';
export interface PomodoroState { mode: PomodoroMode; endsAt?: number }   // idle 没有 endsAt
export const DURATION_MS = { focus: 25 * 60_000, short_break: 5 * 60_000, long_break: 15 * 60_000 } as const;

export function restorePomodoro(stored: string | null, now: number):
  { state: PomodoroState; releaseOnBoot: boolean };    // 实现 10.6、10.7、10.11
export function selectMode(mode: PomodoroMode, now: number): PomodoroState;   // 10.9：从完整时长开始
export function tick(state: PomodoroState, now: number):
  { state: PomodoroState; transition?: { from: PomodoroMode; to: PomodoroMode } };   // 10.3、10.4
export function remainingSeconds(state: PomodoroState, now: number): number | null; // ceil((endsAt - now) / 1000)，下限 0
export function formatMmSs(seconds: number): string;                               // 'MM:SS'
```

- 剩余时间总是由 `endsAt - now` 计算，不累加 tick 次数，因此标签页节流或刷新都不会累积误差（Requirement 10.2）。
- 引擎每秒调度一次 `tick`；到期后的转换以当前时刻为新阶段起点（Focus → Short_Break 从 05:00 开始）。
- 每次模式变化同步写入 `hearth.v1.pomodoro`（Requirement 10.5）。
- 从 Focus 进入 Release_Phase 的每条路径都发出同一个 `focus_released` 通知，由引擎调用 Pending_Batch 释放。

### 7. Scene_Manager（`engine/scene-manager.ts`）

```ts
export type SceneId = 'main' | 'archive';
export interface SceneState { scene: SceneId; transition: null | { to: SceneId; startedAt: number } }
export function requestScene(s: SceneState, to: SceneId, now: number): SceneState;   // 转场中或同场景时原样返回
export function completeTransition(s: SceneState): SceneState;
```

- 转场时长 950 ms（加上一帧渲染余量，仍满足 1000 ms 上限）；转场对象带 `durationMs`，渲染层按它播放镜头关键帧。转场期间的新请求直接忽略，不排队（Requirement 1.5）；目标等于当前场景时不转场（Requirement 1.6）。
- 场景不持久化，启动时总是 `main`（Requirement 1.1）。
- 转场完成回到 `main` 时触发 `director.evaluate()`（Requirement 1.10）；在 IDLE（`connection.mode` 为 null）下 `isPlayable` 为 false，该次评估不会开始演出，只有用户显式选择来源后才会实际播放。

### 8. Character_State_Machine（`engine/characters/`）

角色状态 ID 同时就是动作标识（actionId），绑定表以它为键。

```ts
export type CharacterId = 'fish' | 'penguin' | 'fox' | 'imp' | 'dragon';
export interface CharacterPose {
  state: CharacterStateId;      // 即动作标识
  bubbleKey?: MessageKey;       // 气泡文案键；气泡同时显示所演事件的 Data_Source 标签
  zzz: boolean;
  props?: readonly PropId[];    // 例如 'paper.manuscript'
}
export type CharacterBoard = Readonly<Record<'fish' | 'penguin' | 'imp', CharacterPose>>;

export interface PerformanceStep {
  atMs: number;
  durationMs: number;
  character: 'fish' | 'penguin' | 'imp';
  pose: CharacterPose;
  vfx?: readonly VfxId[];
  propMotion?: { prop: PropId; from: RoomPointId; to: RoomPointId };
}
export interface PerformanceScript {
  eventType: EventType;
  steps: readonly PerformanceStep[];
  naturalDurationMs: number;
  burn: boolean;                // 只有 review.rejected 为 true
}

export const DEFAULT_BOARD: CharacterBoard;
export function scriptFor(record: ArchiveRecord, opts: { withIntro: boolean }): PerformanceScript;
export function applyScript(board: CharacterBoard, script: PerformanceScript): CharacterBoard;  // 未涉及的角色保持原姿态
export function foxPose(mode: ConnectionMode | null, live: LiveStatus): FoxState;  // null（IDLE · No source）→ fox.sleep_aside
export function dragonPose(scene: SceneId, ui: ArchiveInteraction, motions: MotionAvailability): DragonPose;
```

- `scriptFor` 只依赖事件类型和是否带开场，是纯函数，便于对"诚实区分"和"焚烧仅限拒稿"做属性测试。
- 一条演出结束时：队列为空则回到 `DEFAULT_BOARD`；队列非空则直接应用下一条脚本，不回默认（Requirement 12.16）。未被下一条脚本涉及的角色保持原姿态，因此 Imp_Auditor 在非 `compliance.*` 演出期间保持演出开始时的状态（Requirement 13.9）。
- `foxPose` 只看 `mode === 'LIVE' && live.status === 'disconnected'`（Requirement 12.19）。
- `dragonPose` 由场景与档案室交互派生，不经过 Director_Queue（Requirement 12.14）。
- 渲染层规则：某角色在相邻两条脚本之间从"不在场"变为"在场"且新脚本不以入场动作开头时，用 300 ms 淡入过渡，避免瞬移。

各事件的完整编排见"演出编排"一节。

### 9. 适配器（`engine/adapters/`）

```ts
export interface AdapterSink {
  ingestRaw(raw: unknown, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
  ingestParsed(event: AgentEvent, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
}
export interface Adapter { start(): void; stop(): void }

export interface LiveAdapter extends Adapter {
  reconnectNow(): void;                      // 6.7：立即重连并把退避重置为 5 秒
  readonly state: LiveState;
}
export interface DatasetAdapter extends Adapter {   // Replay_Adapter 与 Test_Adapter
  play(): Promise<ReplayRunResult | { kind: 'no_snapshot' }>;
  readonly running: boolean;
}
export function backoffDelaySeconds(failureIndex: number): number;  // 0→5, 1→10, 2→20, 3→40, ≥4→60
```

**Live_Adapter**

- 选择 LIVE 后立即 `eventSourceFactory(liveUrl)`，启动 30 秒打开超时。
- 监听：未命名的 `message`、具名 `heartbeat`，以及 16 种 EventType 同名的具名事件（后端事件命名方式未确认，全部监听可兼容两种做法）。收到任何消息（包括无法解析的消息）都把静默计时器重置为 30 秒（Requirement 6.2）。
- `message` 与 EventType 具名事件的 `data` 交给 `sink.ingestRaw(data, 'live')`；`heartbeat` 不进入 Event_Ingest。
- 转入 Disconnected 时（`onerror`、静默超时、打开超时）：调用 `close()` 关闭原生连接，发出且只发出一条 `system.disconnected`（`event_id = live-disconnected-<now>-<计数器>`，`message` 为原因代码 `error` / `silence_timeout` / `open_timeout`），然后按 `backoffDelaySeconds` 安排重连。断线期间的重连失败不再发事件（Requirement 6.3、6.8）。
- 自行重连时浏览器不会自动携带 `Last-Event-ID`；重连后后端可能重发旧事件，由 Event_Ingest 去重（Requirement 6.11）。
- `stop()`：关闭连接，清除全部计时器，状态回到 Off（Requirement 6.10）。

**Replay_Adapter**

- 启动时不做任何检查。用户主动选择或打开 REPLAY 时，先对同源 /replay/snapshot.json 做只读预检，再决定是否切换：它存在、是 JSON 数组且至少有一条事件通过校验时进入 REPLAY；缺失或无效时不切换（连接模式保持原值，从启动状态选择时即保持 IDLE），显示"暂无真实历史快照 / No real replay snapshot"，不发送事件，也绝不改用测试数据（Requirement 5.10、7.8）。进入 REPLAY 后，play() 才按下列规则回放真实快照。
- 逐条解析；无效条目各追加一条"无法解析"系统条目并计数（Requirement 4.5、7.9）。
- 有效事件按 `parseIsoInstant(timestamp)` 升序稳定排序（Requirement 7.7）。
- 带 artifact 且 `source_url.trim() === ''` 的事件以 `test` 标记并附 `downgrade: 'replay_missing_source_url'`，其余以 `replay` 标记（Requirement 5.2、5.5）。
- 第一条立即发出，之后每 1000 ms 发出一条（Requirement 7.6）。最后一条发出后返回摘要：发出数、因重复被跳过数（来自 `IngestOutcome`）、因校验失败被跳过数（Requirement 7.11）。

**Test_Adapter**

- 数据集为 engine/test-data/ 中的 TypeScript 常量（原始 JSON 对象），同样经 Event_Parser 解析，全部以 test 标记（Requirement 5.3、5.6）。TEST 仅在 import.meta.env.DEV 开发构建中暴露并须由用户手动选择；生产构建不显示 TEST 入口。TEST 模式不持久化，刷新后回到 IDLE。
- 两个 Test_Scenario：`all_samples`（全部示例流按顺序）与 `focus_rejection`（仅一条 `review.rejected`，固定 `event_id = test-focus-rejection-0001`）。
- 发出节奏与摘要同 Replay_Adapter。

**模式切换**（Requirement 5.9）：`setConnectionMode(null)` 停止当前 adapter，进入 IDLE / No source，不删除已存数据、不自动播放、不发网络请求。LIVE 仅在用户显式选择后启动；REPLAY 仅在用户显式选择、且选择时的同源快照预检有效后启动，预检失败时不切换，保持当前模式；TEST 仅供显式开发测试且不持久化。切换、预检或连接失败绝不自动回退/升级为其他模式。队列恢复与消费仍遵守同一番茄钟及房间状态规则（Requirement 7.13）。

### 10. Event_Log 与 Status_Notice（`engine/event-log.ts`、`engine/status-notice.ts`）

```ts
export type LogEntry =
  | { kind: 'event'; seq: number; receivedAt: number; record: ArchiveRecord }
  | { kind: 'system'; seq: number; receivedAt: number; entry: SystemEntry };
export function buildLog(records: readonly ArchiveRecord[], system: readonly SystemEntry[]): LogEntry[];
```

- 排序：`receivedAt` 降序；相同时 `seq` 大者在前（Requirement 16.3）。事件条目与系统条目共用一个 `seq` 计数器，恢复时取全部已存 `seq` 的最大值加一。
- 事件条目显示事件自身的 `timestamp`（本地时间，精确到秒）、EventType 显示名、Data_Source 标签与 `event_id`；带 artifact 的条目可点击打开抽屉。
- 系统条目持久化到 `hearth.v1.syslog`，最多保留最近 500 条。
- Status_Notice 是顶栏内的一行文字，同一时刻只显示最新一条，8 秒后淡出。种类：`no_replay_snapshot`、`archive_persist_failed`、`archive_partial_restore`、`replay_summary`。Focus 且静默开关开启时不显示 `replay_summary`（Requirement 7.12）；存储类警告不属于事件提示，照常显示。

### 11. 持久化（`engine/persistence/`）

```ts
export interface Persistence {
  readonly available: boolean;
  load<K extends PersistKey>(key: K): LoadResult<PersistShape[K]>;   // 'missing' | 'corrupt' | { ok, data, droppedCount }
  save<K extends PersistKey>(key: K, data: PersistShape[K]): boolean; // false 表示写入失败（已捕获异常）
}
```

- 启动时探测 `localStorage`（读取、写入测试键都要包在 try 中）。不可用时改用 `MemoryStorage`，`available = false`，并显示本地保存失败警告。
- 所有值包在 `{ "schema": 1, "data": ... }` 中；schema 不符视为损坏。
- 存档恢复逐条校验：每条记录的 `event` 重新经 Event_Parser 校验，`seq`、`receivedAt`、`dataSource` 也要合法；无效条目丢弃并计数，有丢弃时显示"部分存档未能恢复"（Requirement 8.9）。
- 本轮假设单标签页使用。两个标签页同时打开会各自运行适配器并互相覆盖存储键；后续可用 `navigator.locks` 让第二个标签页只读，本轮只在文档中说明。
- 容量：`localStorage` 通常约 5 MB，单条记录约 1–3 KB，本轮演示规模足够；超出时走写入失败路径。

### 12. 来源详情视图模型（`engine/provenance/`）

```ts
export type FieldDisplay = { kind: 'raw'; text: string } | { kind: 'not_provided' };
export type UrlDisplay =
  | { kind: 'link'; href: string; text: string }        // text 为完整原文
  | { kind: 'invalid'; text: string }                    // 纯文本 + "链接无效 / Invalid link"
  | { kind: 'not_provided' };
export type LicenseBadgeView =
  | { kind: 'spdx'; spdx: string; basis: 'github_api' | 'license_file' }
  | { kind: 'spdx_basis_missing'; spdx: string }
  | { kind: 'no_license'; conflictSpdx?: string }        // 未授权，预设保留所有权利；可附"依据冲突"
  | { kind: 'unknown' };                                 // 授权状态未知，不含 SPDX

export function displayField(value: unknown): FieldDisplay;       // 缺失、null、trim 后为空 → not_provided
export function classifySourceUrl(value: string): UrlDisplay;     // /^https?:\/\//i 判断 trim 后的值
export function licenseBadge(spdx?: string, source?: LicenseSource): LicenseBadgeView;
export function licenseSourceLabelKey(source?: LicenseSource): MessageKey | null;
export function toProvenanceView(scrollOrRecord: ArchiveRecord, all: readonly ArchiveRecord[]): ProvenanceView;
```

`licenseBadge` 决策表（`spdx` 指 trim 后的值，展示时仍用原文）：

| license_source | license_spdx | 徽章 |
|---|---|---|
| `none` | 空 | 未授权，预设保留所有权利 |
| `none` | 非空 | 未授权，预设保留所有权利 + 原样 SPDX + "依据冲突" |
| 缺失 | 非空 | 原样 SPDX + "依据缺失" |
| `unknown` | 任意 | 授权状态未知（不显示 SPDX） |
| 缺失 | 空 | 授权状态未知 |
| `github_api` / `license_file` | 非空 | 原样 SPDX，依据显示为 GitHub API / LICENSE 文件 |
| `github_api` / `license_file` | 空 | 授权状态未知（需求未覆盖，见"需求待同步调整"第 i 项） |

抽屉中 `license_spdx` 与 `compliance_note` 字段行始终原样显示原文或"未提供"，徽章只是附加的汇总（Requirement 13.1）。所有文本经 React 文本节点渲染，不使用 `dangerouslySetInnerHTML`。

### 13. I18n_Module（`src/i18n/`）

```ts
export type Lang = 'zh-CN' | 'en';
export type MessageKey = keyof typeof zhCN;            // 以 zh-CN 字典为键全集
export function resolveInitialLanguage(stored: string | null, navigatorLanguages: readonly string[]): Lang;
export function createTranslator(dicts: { 'zh-CN': Partial<Dict>; en: Partial<Dict> }, warn: (msg: string) => void):
  (lang: Lang, key: string, params?: Record<string, string | number>) => string;
```

- `main.tsx` 在 `createRoot().render()` 之前同步调用 `resolveInitialLanguage`，首屏即为正确语言（Requirement 3.5）。存储值不是 `zh-CN` 或 `en`、不存在或存储不可用时，按 `navigator.languages[0] ?? navigator.language` 是否以 `zh` 开头决定（Requirement 3.6）。
- 翻译函数：当前语言缺失 → 另一语言，并对每个"键 + 语言"组合只警告一次；两种语言都缺失 → 返回键名并警告一次（Requirement 3.8、3.9）。
- 事件原文字段永不经过翻译函数（Requirement 3.7）。
- 语言状态放在 React Context 中，切换只引起重渲染，不触碰引擎（Requirement 3.3、3.4）。

### 14. 素材层（`src/assets/`）

```ts
export interface AssetSource {
  id: AssetSourceId;
  path: `public/assets/${string}`;            // 登记路径；运行时 URL 去掉 'public' 前缀
  kind: 'image' | 'sheet' | 'frames';
  expectedSize: { w: number; h: number };      // 单图或单帧尺寸；实际尺寸不符视为无效
  sheet?: { descriptorPath: `public/assets/${string}`; format: 'fish-atlas' | 'penguin-rig'; key?: string };
  frames?: { pattern: string; count: number; fps: number };
  delivery: 'starter_pack' | 'pending';        // pending：起步包未提供
}
export interface StateBinding {
  slotId: string;                              // Asset_Slot 标识，清单内唯一
  character: CharacterId;
  state: CharacterStateId;
  purpose: string;
  sourceId: AssetSourceId;                     // 每个挂载位都登记一个预期路径
  cells?: readonly number[];                   // 使用的 cell 序号（atlas / rig）
  fps?: number;
  loop?: boolean;
  box: RoomBox;                                // 房间坐标显示框（待校准）
  layer: LayerId;
  occluderId?: OccluderId;
  css?: readonly CssMotionId[];
  vfx?: readonly VfxId[];
  props?: readonly PropId[];
  motion?: {                                   // 尚未 runtime 导入并校验的动作序列
    sourceId: AssetSourceId;
    placement: RoomPoint | 'nest_mapping_tbd';
    swapBaseTo?: AssetSourceId;
    hideSprite: boolean | 'tbd';
  };
}
export interface SceneLayerSlot { slotId: string; scene: SceneId; layerName: string; sourceId: AssetSourceId; purpose: string }

export type LoadStatus = 'idle' | 'loading' | 'ok' | 'missing' | 'timeout' | 'size_mismatch' | 'descriptor_invalid';
export type SlotValidity = 'ok' | 'duplicate_id' | 'invalid_path';

export type RenderInstruction =
  | { kind: 'sprite'; url: string; cells: readonly CellRect[]; fps?: number; loop?: boolean; binding: StateBinding }
  | { kind: 'sequence'; frameUrls: readonly string[]; fps: number; placement: RoomPoint; swapBaseTo?: AssetSourceId; hideSprite: boolean }
  | { kind: 'pose_placeholder'; slotId: string; character: CharacterId; state: CharacterStateId; box: RoomBox }
  | { kind: 'motion_placeholder'; slotId: string; base: RenderInstruction }
  | { kind: 'loading'; box: RoomBox };

export function validateManifest(slots: ReadonlyArray<{ slotId: string; path: string }>): Map<string, SlotValidity>;
export function resolveRender(binding: StateBinding, status: ReadonlyMap<AssetSourceId, LoadStatus>,
  validity: ReadonlyMap<string, SlotValidity>): RenderInstruction;
```

- **加载器**：每个 Asset_Source 第一次进入渲染时开始加载，10 秒内完成且尺寸与登记一致才算 `ok`；图集还要成功读取描述文件（`atlas.json` / `penguin-rig.json`）并找到所需 cell。加载中只渲染透明占位框（`loading`），10 秒后仍未完成则转为 `timeout`（Requirement 2.2、2.3）。帧序列必须全部帧都加载成功才算 `ok`，否则整段视为缺失，绝不跳帧播放。
- **清单校验**：所有共享同一 `slotId` 的条目都标记为 `duplicate_id`；路径不以 `public/assets/` 开头标记为 `invalid_path`；每个无效挂载位在控制台警告一次（Requirement 2.8）。
- **resolveRender**（诚实规则的执行点）：挂载位无效或源文件状态不是 `ok` → `pose_placeholder`；源文件可用但 `motion` 指向的序列不可用 → `motion_placeholder`（保留当前真实姿态，加徽标）；只会生成指向该绑定自身 `sourceId` 或 `motion.sourceId` 的 URL。
- **禁止引用参考帧**：任何 Asset_Source 的路径都不得指向 `reference/` 或校准目录，由测试强制检查。
- **两种占位**：
  - 姿态占位（PosePlaceholder）：与挂载位同位置、同尺寸的虚线羊皮纸框，只含文字："占位 / Placeholder"、挂载位标识、角色名与当前状态名（场景图层则为场景名与图层名），按当前语言显示。不画任何模仿美术风格的图形（Requirement 2.4、2.6、2.7）。
  - 动作占位徽标（MotionPlaceholderBadge）：角色旁的小标签"动作素材待接入 / Motion asset pending: <slotId>"，角色保持当前真实姿态。

### 15. 场景组件（`src/components/scene/`）

| 组件 | 职责 |
|---|---|
| `Stage` | 固定 1672×941 房间坐标系，按视口 `contain` 缩放，四周深木色留边；子组件全部使用房间坐标 |
| `SceneRoot` | 按 SceneState 渲染当前房间与树根短廊转场；转场期间屏蔽场景内点击 |
| `MainHearthRoom` / `ArchiveRoom` | 组装各自的图层栈 |
| `BaseLayer` | 渲染底图或场景背景占位 |
| `OccluderLayer` | 用同一底图 + `clip-path: polygon(...)` 重绘前景遮挡区域 |
| `CharacterSprite` | 按 RenderInstruction 播放图集 cell（CSS `background-position`）并叠加 CSS 动作 |
| `FrameSequencePlayer` | Canvas 播放帧序列，帧全部解码（`createImageBitmap`）后才开始；直通 alpha 由浏览器原生处理 |
| `Bubble` / `ZzzMarker` | 角色气泡（状态文案 + Data_Source 标签）与 Zzz 标记 |
| `PosePlaceholder` / `MotionPlaceholderBadge` | 两种占位 |
| VFX：`FireGlow`、`EmberParticles`、`RainWindow`、`WarmLight`、`ChimneySpark`、`BurnEffect`、`SteamPuff`、`StampMark`、`StatusIcon`、`SkylightStars`、`LampGlow` | 程序化光影与粒子，不模仿角色或场景美术 |
| `PaperProp` | 手稿道具（纸张形状的 CSS 元素）与飞行路径 |
| 热点：`ArchiveEntrance`、`DeskManuscript`、`BookshelfRibbons`、`FoxSign`、`ImpHotspot`、`ArchiveReturn`、`ArchiveBaskets`、`ArchiveChest` | 透明 `<button>`，带当前语言的 `aria-label`，可键盘聚焦 |
| `CalibrationOverlay` | 仅开发模式且 URL 含 `?calibrate=1` 时加载：画出热点框、锚点、遮挡多边形、挂载位标识，显示指针所在房间坐标，可半透明叠加参考关键帧 |

每个场景图层外包一个 ErrorBoundary：某层渲染异常时该层显示占位，其余图层与引擎照常运行。

### 16. HUD 组件（`src/components/hud/`）

| 组件 | 职责 | 对应需求 |
|---|---|---|
| TopBar | 顶栏初始显示 IDLE · No source；提供 LIVE / REPLAY / TEST 来源选择（TEST 仅开发环境显示；REPLAY 选项可直接选择，选择时触发同源快照预检，预检失败则不切换，见 Replay_Adapter）、语言切换（显示当前语言）、Status_Notice 文本行；两个场景都显示，z 轴最高 | 3.2、5.8、5.9 |
| `PomodoroHUD` | 四种模式按钮（单一高亮）、MM:SS 倒计时（Idle 不显示数字）、Focus_Quiet_Toggle | 10.1、10.2、10.10、11.12 |
| `Dock` | 专注计时、研究档案、小屋记事、▶ 回放事件；TEST 模式下旁边显示 Test_Scenario 选择；IDLE（No source）与 LIVE 下 ▶ 回放事件禁用 | 7.5、7.10、7.13、16.1 |
| `EventLogPanel` | 日志列表、空状态；带 artifact 的条目可点击 | 16.2–16.4、16.7 |
| `ProvenanceDrawer` | 12 个字段、License_Badge、事件历史、降级说明；关闭按钮与 Esc；内部纵向滚动；非模态 `role="dialog"`，打开时焦点移入、关闭后焦点回到触发元素 | 14.1–14.10、13.1–13.6、5.5 |
| `ArchiveCatalog` | 档案室目录：卷轴卡片按木筐与宝箱分组样式呈现，verdict 与 Data_Source 两组筛选，结果数量、空状态、焚毁与待播送标记 | 15.1–15.10 |
| `ConnectionPanel` | 连接状态（断线 / 重连中）、下次重连倒计时、三个选项（TEST 选项仅开发构建显示；REPLAY 选项触发同样的快照预检） | 6.6、6.7、6.10 |
| `ImpInfoPanel` | 4 类典型授权冲突的静态说明 | 13.7 |
| `DataSourceTag` / `LicenseBadge` | 标签：LIVE 绿、REPLAY 蓝紫、TEST 琥珀，文字始终可见 | 5.7 |

界面中不渲染任何 `<input type="text">`、`<textarea>` 或 `contenteditable` 元素（Requirement 1.2）。仅存在于 UI 层的状态：HUD 与日志面板显隐、抽屉目标、档案目录筛选、连接面板与小恶魔面板开关、档案室龙的交互阶段。这些状态都不随语言切换重置。

### 17. React 绑定（`src/react/`）

```ts
export function EngineProvider(props: { engine: HearthEngine; children: React.ReactNode }): JSX.Element;
export function useEngine<T>(selector: (s: EngineSnapshot) => T): T;   // useSyncExternalStore
export function useEngineCommands(): HearthEngineCommands;

export interface HearthEngineCommands {
  setConnectionMode(mode: ConnectionMode | null): void; // null = IDLE · No source；不创建适配器、不播放队列
  setTestScenario(id: TestScenarioId): void;
  playDataset(): void;
  reconnectLive(): void;
  setPomodoroMode(mode: PomodoroMode): void;
  setFocusQuiet(on: boolean): void;
  requestScene(to: SceneId): void;
}
export interface HearthEngine extends HearthEngineCommands {
  getSnapshot(): EngineSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;              // 取消全部计时器、关闭 EventSource（测试中用于模拟刷新）
}
```

演出渲染组件以 `current.eventId` 作为 key，按 `clock.now() - current.startedAt` 推进时间轴；语言切换不改变 key，演出不会重播（Requirement 3.4）。

## Data Models

### 事件与档案

```ts
export const EVENT_TYPES = [
  'research.started', 'research.progress', 'research.completed', 'research.failed',
  'research.empty', 'research.blocked', 'research.unknown',
  'review.started', 'review.accepted', 'review.rejected', 'review.revision_requested', 'review.blocked',
  'compliance.warning', 'compliance.clear', 'compliance.unknown',
  'system.disconnected',
] as const;
export type EventType = typeof EVENT_TYPES[number];

export const VERDICTS = ['accepted', 'rejected', 'revision_requested', 'blocked', 'pending', 'empty', 'unknown'] as const;
export type Verdict = typeof VERDICTS[number];

export const LICENSE_SOURCES = ['github_api', 'license_file', 'none', 'unknown'] as const;
export type LicenseSource = typeof LICENSE_SOURCES[number];

export type DataSource = 'live' | 'replay' | 'test';
export type ConnectionMode = 'LIVE' | 'REPLAY' | 'TEST'; // connection.mode 可为 null，表示 IDLE · No source（非 Data_Source）

export interface ResearchArtifact {
  run_id: string;
  candidate_id: string;
  title: string;
  summary: string;
  source_url: string;               // 允许空字符串
  license_spdx?: string;
  license_source?: LicenseSource;
  compliance_note?: string;
  verdict: Verdict;
  verdict_reason: string;
  timestamp: string;
  is_replay: boolean;               // 保留原值，但不参与 Data_Source 判定
}

export interface AgentEvent {
  event_id: string;                 // 1–128
  type: EventType;
  artifact?: ResearchArtifact;
  message?: string;                 // ≤ 2000
  timestamp: string;                // 带时区 ISO 8601
}

export type DowngradeReason = 'replay_missing_source_url';

export interface ArchiveRecord {    // 创建后冻结，不再修改
  seq: number;                      // 全局接收序号（与系统条目共用计数器）
  receivedAt: number;               // 接收时刻 epoch 毫秒
  dataSource: DataSource;
  downgrade?: DowngradeReason;
  event: AgentEvent;
}

export type ArtifactKey = string;
export interface ArchiveScroll {
  key: ArtifactKey;
  record: ArchiveRecord;            // 该 Artifact_Key 下 seq 最大的记录
  recordCount: number;
}
```

### 缓冲、队列、番茄钟、日志

```ts
export interface PendingEntry { eventId: string; record: ArchiveRecord }
export interface QueueEntry { eventId: string; record: ArchiveRecord; introBefore: boolean }
// Played_Ledger：内存为 Set<string>，持久化为按写入顺序的 string[]

export interface PomodoroState { mode: PomodoroMode; endsAt?: number }

export type SystemEntry =
  | { seq: number; receivedAt: number; kind: 'unparseable'; rawPreview: string; path: string; reason: ParseErrorReason }
  | { seq: number; receivedAt: number; kind: 'persist_failed'; target: 'archive' | 'pending' | 'queue' | 'played' }
  | { seq: number; receivedAt: number; kind: 'replay_summary'; mode: 'REPLAY' | 'TEST';
      scenario?: TestScenarioId; emitted: number; duplicateSkipped: number; invalidSkipped: number };

export type TestScenarioId = 'all_samples' | 'focus_rejection';
export type LiveStatus = 'off' | 'connecting' | 'connected' | 'disconnected';
export interface LiveState { status: LiveStatus; attemptInFlight: boolean; failureIndex: number; nextRetryAt?: number }

export interface StatusNotice {
  kind: 'no_replay_snapshot' | 'archive_persist_failed' | 'archive_partial_restore' | 'replay_summary';
  at: number;
  params?: Record<string, number | string>;
}

export interface EngineSnapshot {
  scene: SceneState;
  connection: { mode: ConnectionMode | null; live: LiveState; replayAvailable: boolean };  // replayAvailable：启动时为 false（未检查），仅在用户发起的预检成功后为 true
  pomodoro: PomodoroState;
  focusQuiet: boolean;
  archive: readonly ArchiveRecord[];
  pending: readonly PendingEntry[];
  queue: readonly QueueEntry[];
  played: ReadonlySet<string>;
  current: CurrentPerformance | null;
  board: CharacterBoard;
  fox: FoxState;
  chimneySpark: boolean;            // pending.length > 0
  systemLog: readonly SystemEntry[];
  replay: { running: boolean; scenario: TestScenarioId };
  notice: StatusNotice | null;
  persistence: { available: boolean; archiveDirty: boolean };
}
```

### 持久化键

所有值的外层结构为 `{ "schema": 1, "data": <下表内容> }`。

| 键 | data 内容 | 写入时机 | 恢复规则 |
|---|---|---|---|
| `hearth.v1.archive` | `ArchiveRecordJson[]`（`event` 为规范 JSON 对象） | 每次追加记录；`archiveDirty` 时下次变化重写全部 | 逐条校验，丢弃无效条目（8.4、8.9） |
| `hearth.v1.played` | `string[]` | 每次演出完成 | 先于队列恢复 |
| `hearth.v1.queue` | `QueueEntryJson[]` | 入队、出队 | 过滤已演出与重复 event_id |
| `hearth.v1.pending` | `PendingEntryJson[]` | 追加、释放 | 过滤已演出 event_id，按 seq 排序 |
| `hearth.v1.pomodoro` | `{ mode, endsAt? }` | 模式变化 | `restorePomodoro` |
| `hearth.v1.focusQuiet` | `boolean` | 切换 | 缺失或损坏 → `true` |
| `hearth.v1.lang` | `'zh-CN' \| 'en'` | 选择语言 | `resolveInitialLanguage` |
| `hearth.v1.syslog` | `SystemEntry[]`（最多 500 条） | 新增系统条目 | 丢弃无效条目 |

启动恢复顺序：语言（渲染前）→ 存档 → Played_Ledger → 队列 → 缓冲 → 静默开关 → 番茄钟（可能触发释放，只把 Pending_Batch 移入 Director_Queue，不播放）→ 系统日志 → `seq` 计数器 → 场景设为 `main` → 连接模式设为 null（IDLE · No source），跳过 `director.evaluate()`；用户显式选择来源后才评估队列。

### 角色状态

| 角色 | 状态 ID（即动作标识） |
|---|---|
| Fish_Agent | `fish.idle`、`fish.leaving`、`fish.batch_entrance`、`fish.entrance_manuscript`、`fish.entrance_empty_handed`、`fish.handover`、`fish.tap_pot`、`fish.celebrate`、`fish.searched_empty`、`fish.blocked_gate`、`fish.timed_out`；预留 `fish.idle_popsicle`（未接入状态机） |
| Penguin_Agent | `penguin.doze`、`penguin.receive`、`penguin.approve_shelve`、`penguin.toss_burn`、`penguin.stamp_return`、`penguin.review_blocked` |
| Imp_Auditor | `imp.doze`、`imp.license_risk`、`imp.no_conflict`、`imp.undetermined` |
| Fox_Guard | `fox.sleep_aside`、`fox.guard_hearth` |
| Dragon_Archivist | `dragon.doze`、`dragon.awake`、`dragon.pull_scroll`、`dragon.read`、`dragon.read_hold` |

### 房间坐标模型

```ts
export interface RoomPoint { x: number; y: number }               // 房间坐标，原点为底图左上角，单位为底图像素
export interface RoomBox { x: number; y: number; w: number; h: number }
export type RoomPolygon = readonly RoomPoint[];                    // 遮挡区域与雨窗裁切
export interface Hotspot { id: HotspotId; box: RoomBox; labelKey: MessageKey }
```

两间房的底图都是 1672×941，所有坐标统一在这个"房间坐标"中描述，`Stage` 统一缩放。坐标集中存放在 `src/assets/layout.ts`，下表数值均为目测近似，标注"待校准"，在校准模式下逐项确认。

### 测试样例数据集（Test_Adapter，`engine/test-data/`）

全部是手写的测试数据，Data_Source 一律为 `test`，不进入 Replay_Adapter 数据集（Requirement 5.6）。约定：

- 每条流共享一个 `run_id`（`test-run-<流名>`），以不带 artifact 的 `research.started` 开头；其后的事件携带同一 `candidate_id` 的 ResearchArtifact，因此每条流在档案室中对应一个 Archive_Scroll。
- 每个 artifact 的 `title` 以"测试样例 / Test sample："开头；`source_url` 只使用 `https://example.com/…`、`https://example.org/…` 或空字符串（Requirement 7.3）。
- `event_id` 形如 `test-<流名>-<两位序号>`，`timestamp` 为固定的带 `Z` 时间字符串，流与流之间不重叠。
- 授权字段覆盖 License_Badge 决策表的各分支，用于界面演示与组件测试。

| 流 | 事件序列 | 结局 | 覆盖 | 授权字段 |
|---|---|---|---|---|
| `accepted` | started → progress → completed → review.started → compliance.clear → review.accepted | `review.accepted` | 7.1、`compliance.clear` | `MIT` + `github_api` |
| `rejected` | started → completed → review.started → review.rejected | `review.rejected` | 7.1 | 无 `license_source`、无 SPDX（授权状态未知） |
| `revision` | started → completed → review.started → review.revision_requested | `review.revision_requested` | 7.1 | `Apache-2.0` 无 `license_source`（依据缺失） |
| `license-warning` | started → completed → compliance.warning | `compliance.warning` | 7.1 | `GPL-3.0-only` + `license_file`，compliance_note 说明"GPL 代码混入 MIT 项目（测试样例）" |
| `empty` | started → research.empty | — | `research.empty`，verdict `empty`，`source_url` 为空 | 无 |
| `blocked` | started → research.blocked | — | `research.blocked`，verdict `blocked` | 无 |
| `unknown` | started → research.unknown | — | `research.unknown`，verdict `unknown` | `unknown` |
| `review-blocked` | started → completed → review.started → review.blocked | — | `review.blocked`，verdict `blocked` | `none`（未授权，预设保留所有权利） |
| `license-unknown` | started → completed → compliance.unknown | — | `compliance.unknown` | `none` + `CC-BY-NC-4.0`（依据冲突） |

Test_Scenario：

- `all_samples`：上表 9 条流按表中顺序首尾相接，共 30 条事件，按 1000 ms 间隔约 29 秒回放完。
- `focus_rejection`：只有 1 条 `review.rejected` 事件，`event_id = test-focus-rejection-0001`，artifact 的 verdict 为 `rejected`，`source_url = https://example.com/test-sample/focus-rejection`，带非空 `verdict_reason`。它与 `rejected` 流的 event_id 不同，两个场景先后回放不会互相去重。

`engine/test-data/` 的一致性由单元测试检查（见"Testing Strategy"）：每条事件都能通过 Event_Parser；7.1 的四种结局与 7.2 的六种 EventType 都出现；每个 artifact 的 title 或 summary 含"测试样例 / Test sample"；`source_url` 只用示例域名或空字符串。

## 素材清单与状态绑定

### Asset_Source 登记

| sourceId | 登记路径（`public/assets/…`） | 类型 | 尺寸 | 交付状态 | 说明 |
|---|---|---|---|---|---|
| `src.room.main` | `rooms/hearth-main.png` | image | 1672×941 RGB | 起步包 | 主屋整张底图，遮挡层由它裁切 |
| `src.room.archive` | `rooms/archive.png` | image | 1672×941 RGB | 起步包 | 档案室底图，含左侧卷轴筐 |
| `src.room.archive_no_left_basket` | `rooms/archive-no-left-basket.png` | image | 1672×941 RGB | 起步包 | 与上图唯一差异是 x≈556–696、y≈520–690 区域：此图该处为书架书本，没有左筐 |
| `src.fish.fall_roll` | `characters/small-fish/entrance/assets/fall-roll-v1.png` | sheet（`entrance/atlas.json` 键 `fall-roll-v1.png`） | 1246×1263，16 cell（4×4，约 311×316） | 起步包 | 倒栽葱滑入：张臂下落 → 手撑地 → 锅翻转翻滚 → 倒扣在锅里 → 滚动 → 起身 → 站立微笑 |
| `src.fish.tap_peace` | `characters/small-fish/entrance/assets/tap-peace-v1.png` | sheet（键 `tap-peace-v1.png`） | 1774×887，8 cell（4×2，约 444×444） | 起步包 | #0 站立、#1 举手、#2 挥手、#3 手触锅、#4 挥手、#5 欢呼、#6 比耶、#7 闭眼比耶 |
| `src.fish.rest_seated` | `characters/small-fish/rest/rest-girl-seated.png` | image（cell = alpha 包围盒 x26–1094、y94–1283） | 1173×1341 RGBA，背景 alpha 0 | 补充交付（`handoff-assets/rest-girl-seated.png`，不在起步包清单中） | 旧版透明打盹坐姿：闭眼、双手放在膝上、鱼尾在左侧。sha256 由 `scripts/assets-supplement.json` 登记，按接收时的文件现算 |
| `src.penguin.rig` | `characters/penguin/chair-sleep/assets/penguin-left-seat-rig-v2.png` | sheet（`chair-sleep/penguin-rig.json`） | 1254×1254，4 cell（627×627） | 起步包 | #0 身体与披风（无头）、#1 南瓜帽头部（闭眼）、#2 完整睡姿合成、#3 系蝴蝶结的大葱 |
| `src.fox.sleep` | `characters/z-fox/sleep-v2.png` | image（cell = alpha 包围盒 x164–1556、y6–872） | 1774×887 | 起步包 | 单个蜷缩造型，戴闭眼图案眼罩与 Z 发饰；图中没有木牌 |
| `src.dragon.sleep` | `characters/dragon/sleep-v3.png` | image（alpha 包围盒 x412–1362、y340–774） | 1454×1082 | 起步包 | 现行睡姿，按睡窝锚点放置 |
| `src.dragon.wake` | `characters/dragon/wake/frames/frame_%04d.png` | 97 帧，24 fps，约 4.04 s | 1116×830 直通 alpha | 已制作并获准；完整序列单独归档，未包含于轻量起步包；运行时导入待办 | runtime 导入并校验前保持真实睡姿（sleep-v3）并显示动作占位徽标；导入并校验后使用单独的睡窝映射锚点播放（映射待校准；校准前不套用睡姿坐标，也不套用 (530,352)） |
| `src.dragon.pull` | `characters/dragon/pull/frames/frame_%04d.png` | 97 帧，24 fps，约 4.04 s | 650×358 直通 alpha | 已制作并获准；完整序列单独归档，未包含于轻量起步包；运行时导入待办 | 导入并校验前保留动作占位；完成后从现有卷轴锚点 (530,352) 播放 |
| `src.dragon.read` | `characters/dragon/read/frames/frame_%04d.png` | 141 帧，24 fps，约 5.875 s | 650×358 直通 alpha | 已制作并获准；完整序列单独归档，未包含于轻量起步包；运行时导入待办 | 导入并校验前保留动作占位；完成后按批准 timeline 播放并在 (530,352) 锚定 |
| `src.imp.doze` / `src.imp.license_risk` / `src.imp.no_conflict` / `src.imp.undetermined` | `characters/imp/{doze,license-risk,no-conflict,undetermined}.png` | image | 待定 | 待交付 | 无已核实素材 |
| `src.fish.idle_popsicle` | `characters/small-fish/idle-popsicle.png` | image | 待定 | 待交付（预留） | 舔草莓冰棍待机，本轮不接入状态机 |

说明：

- 小肥鱼 atlas 每个 cell 还带有 111 个小数组成的 `support` 数组，含义未写明。设计不依赖它，只使用 `cell` 与 `bounds`（列入待确认问题）。
- 企鹅 rig 没有给出头部相对身体的偏移，需在校准模式下以 #2 合成图为参照对齐 #0 与 #1。`layout.ts` 中 `penguinRig.calibrated` 为 `false` 时，所有企鹅状态改用 #2 整图加整图 CSS 动作。
- 素材清单写着小z狐"需提取正确 cell"，但图中只有一个造型，本轮以 alpha 包围盒作为 cell（列入待确认问题）。
- `handoff-assets/reference/dragon-motion-samples/*` 仅含参考帧与清单，不是完整序列，不用于实际播放。wake/pull/read 的完整 RGBA 序列已制作并获准，单独归档且不在轻量包中；本轮不导入或上传。实际 runtime 导入及校验前继续显示动作占位。

### 诚实描绘规则

1. 一个 State_Binding 只能使用确实描绘该动作的帧或姿态。
2. 在已认可的姿态上叠加 CSS 位移、旋转、缩放、透明度变化、程序化 VFX 与纸张道具是允许的（README 明确允许"用角色原坐姿、纸张和 CSS/VFX 表达"）。
3. 小恶魔所有状态继续显示标注占位。小肥龙 wake/pull/read 的完整序列已制作并获准，但尚未 runtime 导入和验证；验证前保留动作占位，确认导入后再显示相应真实动作。
4. 不使用 README 所说的"被淘汰试片"，不使用参考关键帧，不使用其他角色的素材。

### 状态绑定表

表中"本轮渲染"取值：**REAL**（直接使用素材帧）、**REAL+CSS/VFX**（素材姿态叠加 CSS 动作、VFX 或纸张道具）、**PLACEHOLDER**（姿态占位）、**REAL+动作占位**（真实姿态 + 动作占位徽标）。

#### Fish_Agent

| 状态 | slotId | 触发 | 本轮渲染 | 帧 | CSS / VFX / 道具 |
|---|---|---|---|---|---|
| `fish.idle` | `slot.fish.idle` | 默认 | REAL+CSS/VFX | rest-girl-seated 整图 | 坐在壁炉左前方打盹：约 4 秒一次的轻微呼吸，鼻尖睡眠泡泡随呼气鼓起、吸气缩小，每三次呼吸破一次（程序化 VFX）；出现时 0.5 秒淡入 |
| `fish.leaving` | `slot.fish.leaving` | `research.started` | REAL+CSS/VFX | tap-peace #2、#4（挥手）| 挥手后向烟囱方向上移并淡出，之后到演出结束不渲染 |
| `fish.batch_entrance` | `slot.fish.batch-entrance` | 缓冲释放开场 | REAL | fall-roll #0–#15，12 fps，约 1333 ms | 前半段在壁炉遮挡层之后，后半段移到遮挡层之前 |
| `fish.entrance_manuscript` | `slot.fish.entrance-manuscript` | `research.completed` | REAL+CSS/VFX | fall-roll #0–#15，再 tap-peace #0 | 落地后手持纸张道具 |
| `fish.entrance_empty_handed` | `slot.fish.entrance-empty-handed` | `research.failed` | REAL+CSS/VFX | fall-roll #0–#15，再 tap-peace #0 | 不持纸，头顶一小团灰烟 |
| `fish.handover` | `slot.fish.handover` | `review.started` | REAL+CSS/VFX | tap-peace #1 | 纸张道具从鱼手飞向企鹅 |
| `fish.tap_pot` | `slot.fish.tap-pot` | `research.progress`；`review.revision_requested`（退稿之后） | REAL+CSS/VFX | tap-peace #2、#3 循环，4 fps（帧选择待校准）| 锅顶蒸汽 |
| `fish.celebrate` | `slot.fish.celebrate` | `review.accepted` | REAL+CSS/VFX | tap-peace #5、#6、#7，6 fps | 星点闪光 |
| `fish.searched_empty` | `slot.fish.searched-empty` | `research.empty` | REAL+CSS/VFX | tap-peace #0 | 空网 / 放大镜图标 |
| `fish.blocked_gate` | `slot.fish.blocked-gate` | `research.blocked` | REAL+CSS/VFX | tap-peace #0 | 锁与验证码图标 |
| `fish.timed_out` | `slot.fish.timed-out` | `research.unknown` | REAL+CSS/VFX | tap-peace #0 | 沙漏图标 |
| `fish.idle_popsicle` | `slot.fish.idle-popsicle` | 预留，不触发 | PLACEHOLDER | — | 素材与需求确认后再接入 |

fall-roll 与 tap-peace 两张图集的人物比例不同，每个绑定的 `box` 需单独校准，使站立身高一致。fall-roll 各帧按 cell 左上角共同原点叠放，`layout.ts` 允许为单帧填写偏移（默认为 0）。

#### Penguin_Agent

企鹅的家是左窗边的红椅（素材清单："认可的左窗原红椅睡姿；沿用遮挡关系，不新画椅子"），身体下半部被红椅遮挡层盖住。只有闭眼美术，所有状态保持闭眼。

| 状态 | slotId | 触发 | 本轮渲染 | 部件 | CSS / VFX / 道具 |
|---|---|---|---|---|---|
| `penguin.doze` | `slot.penguin.doze` | 默认 | REAL+CSS/VFX | #2 合成图（或已校准的 #0+#1+#3） | Zzz、缓慢呼吸 |
| `penguin.receive` | `slot.penguin.receive` | `review.started` | REAL+CSS/VFX | #0+#1+#3 | 移除 Zzz，头部抬起约 8°，纸张落到膝上 |
| `penguin.approve_shelve` | `slot.penguin.approve-shelve` | `review.accepted` | REAL+CSS/VFX | #0+#1+#3 | 点头两次，纸张沿弧线飞入右侧书架 |
| `penguin.toss_burn` | `slot.penguin.toss-burn` | `review.rejected` | REAL+CSS/VFX | #0+#1+#3 | 大葱挥动，纸张从红椅沿弧线落入炉膛，触发 Burn_Effect |
| `penguin.stamp_return` | `slot.penguin.stamp-return` | `review.revision_requested` | REAL+CSS/VFX | #0+#1+#3 | 纸上出现红色"修订 / REVISE"印章，纸张飞回小肥鱼 |
| `penguin.review_blocked` | `slot.penguin.review-blocked` | `review.blocked` | REAL+CSS/VFX | #0+#1+#3 | 头部歪斜，纸张留在膝上，暂停图标 |

rig 未校准时：使用 #2 整图，点头与歪头改为整图绕座位支点小幅旋转，不显示大葱单独挥动。

#### Fox_Guard

| 状态 | slotId | 触发 | 本轮渲染 | 位置 | 附加 |
|---|---|---|---|---|---|
| `fox.sleep_aside` | `slot.fox.sleep-aside` | 默认 | REAL | 主客厅右侧地毯边、靠近书架，不挡壁炉 | 小 Zzz |
| `fox.guard_hearth` | `slot.fox.guard-hearth` | LIVE 且断线 | REAL+CSS/VFX | 同一素材移到炉膛正前方，盖住炉膛下半部分 | 600 ms 滑入；炉火光强降低约 40%；HTML 木牌按钮"休息中 zzz / Resting zzz" |

木牌是叠在角色上的 `<button>`，可访问名称随语言切换，点击打开连接面板（Requirement 6.6）。素材图中没有木牌，因此不画假的木牌图形，只用羊皮纸风格的 HTML 控件。

#### Imp_Auditor

位置：壁炉右侧、坩埚与右侧书架之间的阴影处。全部状态本轮为 PLACEHOLDER，素材放到登记路径后自动显示（Requirement 2.5、2.9）。

| 状态 | slotId | 触发 | 本轮渲染 | VFX |
|---|---|---|---|---|
| `imp.doze` | `slot.imp.doze` | 默认 | PLACEHOLDER | Zzz |
| `imp.license_risk` | `slot.imp.license-risk` | `compliance.warning` | PLACEHOLDER | 气泡下方红色波浪线 |
| `imp.no_conflict` | `slot.imp.no-conflict` | `compliance.clear` | PLACEHOLDER | 绿色对勾火漆印 |
| `imp.undetermined` | `slot.imp.undetermined` | `compliance.unknown` | PLACEHOLDER | 灰色问号 |

#### Dragon_Archivist

| 状态 | slotId | 触发 | 本轮渲染 | runtime 导入并校验后 |
|---|---|---|---|---|
| `dragon.doze` | `slot.dragon.doze` | 默认；离开档案室 | REAL（sleep-v3，睡窝锚点）+ Zzz | 不变 |
| `dragon.awake` | `slot.dragon.awake` | 进入档案室 | REAL+动作占位（移除 Zzz，保持睡姿，徽标 `slot.dragon.awake`） | runtime 导入并校验通过、且单独的睡窝映射锚点校准后才播放 wake 97 帧并停在末帧，播放时使用该映射锚点，不套用睡姿坐标；此前保持真实睡姿（sleep-v3）并显示动作占位徽标 |
| `dragon.pull_scroll` | `slot.dragon.pull-scroll` | 拉取并展开 Archive_Scroll | 导入前 REAL + 动作占位；runtime 校验后播放已批准的 pull 序列 | 保持既有锚点 (530,352)，使用 `archive-no-left-basket.png`，不改变房间对齐 |
| `dragon.read` | `slot.dragon.read` | 阅读并收卷 | 导入前 REAL + 动作占位；runtime 校验后播放已批准的 read 序列 | 保持既有锚点 (530,352)，依批准 timeline 动作 |
| `dragon.read_hold` | `slot.dragon.read-hold` | read 结束且抽屉仍打开 | REAL+动作占位 | 停在 read 第 140 帧；抽屉关闭后 300 ms 交叉淡化回睡姿并换回 `archive.png` |

档案室交互规则：

- 点击卷轴立即打开 Provenance_Drawer，数据展示从不等待龙的动画（Requirement 14.1 的 300 ms 时限）。龙的动作与抽屉并行。
- 两张档案室底图在任何时刻只渲染一张。
- 睡窝上的龙与较低处的筐使用各自的接地线与接触阴影，不共用同一高度（README 要求）。
- 动作结束是卷起卷轴，没有"放回筐"的动作；回到睡姿时用交叉淡化，不编造归筐动作。
- 序列只在进入档案室后懒加载；runtime 导入并校验通过前（包括全部帧加载完成前）保持真实睡姿并显示动作占位徽标。

## 场景布局与图层

### 主客厅（房间坐标，均为待校准近似值）

| 区域 | 范围 | 用途 |
|---|---|---|
| 拱形雨窗（含月亮） | x 170–440，y 90–400 | 雨的裁切多边形；窗棂遮挡多边形 |
| 书桌（摊开的书、羽毛笔、台灯） | x 120–500，y 340–700 | 书桌手稿热点 x 300–450，y 420–500 |
| 红椅（披肩） | x 410–590，y 440–665 | 企鹅座位；红椅前部遮挡多边形 |
| 石砌壁炉与壁炉台 | x 735–1130，y 190–470 | 壁炉台横梁与两侧立柱遮挡多边形 |
| 炉膛 | x 820–1030，y 290–460 | 火光、Burn_Effect 中心约 (925, 400) |
| 炉前平台 | y 460–515 | 小肥鱼落地线 |
| 烟囱（壁炉上方石墙） | x 790–1090，y 0–190 | Chimney_Spark 位于顶边约 (940, 10) |
| 坩埚 | x 1110–1220，y 300–470 | — |
| 右侧高书架 | x 1240–1672，y 80–600 | 书架条目丝带热点 x 1260–1650，y 120–560 |
| 书架下宝箱 | x 1285–1370，y 440–510 | — |
| 右下卷轴筐 | x 1570–1672，y 480–620 | — |
| 圆形地毯 | x 470–1410，y 590–830 | 小肥鱼待机与小z狐默认位置所在 |
| 左上角档案入口 | 约 x 24–360，y 24–80（HTML 标签） | "ARCHIVE · 真实历史档案"按钮 |

角色锚点（脚底中心，待校准）：

| 角色 / 状态 | 锚点 | 显示高度约 |
|---|---|---|
| 小肥鱼待机 | (820, 655) | 300 |
| 小肥鱼入场路径 | (925, 330) → (925, 490) → (820, 655) | — |
| 企鹅（红椅） | (500, 600) | 230 |
| 小z狐默认 | (1340, 840) | 宽约 380 |
| 小z狐挡炉 | (925, 560) | 宽约 380 |
| 小恶魔占位框 | x 1150–1250，y 470–590 | — |

道具路径端点：鱼手 (860, 470)；企鹅膝上 (500, 560)；书架 (1330, 300)；炉膛 (925, 400)。

### 档案室（房间坐标，待校准）

| 区域 | 范围 | 用途 |
|---|---|---|
| 左侧树根走廊 | x 0–330，y 180–650 | 返回入口热点 + HTML 标签"← 返回壁炉 / Back to hearth" |
| 星空天窗 | x 650–950，y 0–170 | 星光闪烁 VFX 裁切 |
| 星形吊灯 | 若干，校准时登记 | 灯光呼吸 VFX |
| 星光书窝 | x 720–1520，y 470–770 | 小肥龙睡姿锚点 |
| 左卷轴筐（仅 `archive.png`） | x 556–696，y 520–690 | 热点：目录筛选"全部" |
| 右卷轴筐 | x 1520–1640，y 480–700 | 热点：目录筛选"Rejected" |
| 雕花宝箱 | x 1370–1590，y 630–780 | 热点：目录筛选"Accepted" |
| 抽卷 / 阅读叠层 | 原点 (530, 352)，650×358 | runtime 导入并校验后播放 pull 与 read |

进入档案室时目录面板自动打开且筛选为"全部"（Requirement 15.1、15.2）；木筐与宝箱热点只是快捷预设。目录面板停靠在视口左侧，抽屉从右侧滑出，两者可以同时打开。

### 图层栈

```mermaid
flowchart TB
  subgraph Main["Main_Hearth_Room（自下而上）"]
    M0["z0 底图 hearth-main.png"]
    M1["z1 后景 VFX：炉火光、暖光、雨（裁切到窗玻璃）"]
    M2["z2 遮挡层之后的角色：入场前半段的小肥鱼、红椅上的企鹅"]
    M3["z3 遮挡层：壁炉台与立柱、红椅前部、窗棂（同一底图 + clip-path）"]
    M4["z4 前景角色与道具：小肥鱼、小z狐、小恶魔占位、纸张"]
    M5["z5 前景 VFX：余烬粒子、Burn_Effect、蒸汽、印章、状态图标、Chimney_Spark"]
    M6["z6 气泡、Zzz、动作占位徽标"]
    M7["z7 热点与 HTML 标签：档案入口、书桌手稿、书架丝带、狐狸木牌"]
    M0 --> M1 --> M2 --> M3 --> M4 --> M5 --> M6 --> M7
  end
  subgraph Archive["Archive_Room（自下而上）"]
    A0["z0 底图 archive.png 或 archive-no-left-basket.png（互斥）"]
    A1["z1 后景 VFX：天窗星光、吊灯光"]
    A2["z2 小肥龙睡姿或 wake 序列"]
    A3["z3 pull / read 叠层（原点 530,352）"]
    A4["z4 前景 VFX：浮尘"]
    A5["z5 气泡、Zzz、动作占位徽标"]
    A6["z6 热点：返回走廊、左右卷轴筐、宝箱"]
    A0 --> A1 --> A2 --> A3 --> A4 --> A5 --> A6
  end
```

- 遮挡层与底图出自同一张平面画，二者之间不做视差位移，否则会错位。视差只用于 VFX 层（例如余烬与浮尘随指针偏移不超过 6 个房间像素）。
- 炉火光位于 z1，小z狐位于 z4，挡炉时自然盖住部分火光；同时把火光强度降低约 40%（Requirement 6.4）。
- 循环效果（火光、暖光粒子、雨）在主客厅始终运行，不受番茄钟与队列影响（Requirement 1.7）。
- 树根短廊转场（总时长 950 ms，满足 1000 ms 上限）：镜头用"视口矩形"关键帧描述，只移动和缩放现有底图，不新增像素。
  - 去档案室：主客厅向左上角档案入口推进并压暗（0–38%）；短暂全暗（约 32–42%）；档案室从左侧树根走廊深处的特写开始（视口宽约 420，约 4 倍），沿走廊拉出到廊口（约 56%），再横移到小肥龙睡窝前的近景（约 84%），最后轻微回弹到整屋视角（100%）。落点时在睡窝前沿扬起一小团浮尘（程序化 VFX）。
  - 回壁炉：反向，档案室从整屋视角推进到走廊深处并压暗，主客厅从档案入口处的特写拉回整屋。
  - 转场期间场景内的文字热点（档案入口、"← 返回壁炉"）隐藏，结束后淡入；点击仍被屏蔽。
  - 开发模式可用 `?transitionMs=` 临时调整时长（300–4000）比较手感；超过 1000 ms 不满足 Requirement 1.3，只用于试看。
- `prefers-reduced-motion: reduce` 时：转场改为 200 ms 交叉淡化；粒子数量降到约四分之一；雨改为静态细线；fall-roll 入场改为在落点淡入站姿。引擎时长不变，状态变化与气泡照常显示。

## 演出编排

每条脚本的实际时长为 `max(自然时长, 最短演出时长)`，默认最短 2000 ms。气泡显示所演事件的 Data_Source 标签。下表中的气泡文案以"中文 / English"形式给出，按当前语言只显示其一（Requirement 12.17）。

| EventType | 小肥鱼 | 大葱企鹅 | 契约小恶魔 | Burn | 自然时长 | 气泡 |
|---|---|---|---|---|---|---|
| `research.started` | `fish.leaving` | 保持 | 保持 | 否 | 1800 ms | 出门检索 / Off to research |
| `research.progress` | `fish.tap_pot` | 保持 | 保持 | 否 | 2000 ms | 思考中 / Thinking |
| `research.completed` | `fish.entrance_manuscript` | 保持 | 保持 | 否 | 2533 ms | 研究完成 / Research completed |
| `research.failed` | `fish.entrance_empty_handed` | 保持 | 保持 | 否 | 2533 ms | 研究失败 / Research failed |
| `research.empty` | `fish.searched_empty` | 保持 | 保持 | 否 | 2400 ms | 搜索完成，未找到结果 / Searched, nothing found |
| `research.blocked` | `fish.blocked_gate` | 保持 | 保持 | 否 | 2400 ms | 被登录或验证码拦截 / Blocked by login or captcha |
| `research.unknown` | `fish.timed_out` | 保持 | 保持 | 否 | 2400 ms | 超时或状态不明 / Timed out or unknown |
| `review.started` | `fish.handover` | `penguin.receive` | 保持 | 否 | 2200 ms | 审稿中 / Reviewing |
| `review.accepted` | `fish.celebrate` | `penguin.approve_shelve` | 保持 | 否 | 2600 ms | 收录入架 / Shelved |
| `review.rejected` | 保持 | `penguin.toss_burn` | 保持 | **是** | 2600 ms | 拒稿，投入壁炉（记录保留） / Rejected, into the fire (record kept) |
| `review.revision_requested` | 先保持，退稿后 `fish.tap_pot` | `penguin.stamp_return` | 保持 | 否 | 2400 ms | 请修订 / Revision requested；鱼：返工中 / Revising |
| `review.blocked` | 保持 | `penguin.review_blocked` | 保持 | 否 | 2200 ms | 审稿受阻 / Review blocked |
| `compliance.warning` | 保持 | 保持 | `imp.license_risk` | 否 | 2400 ms | 发现授权风险 / License risk |
| `compliance.clear` | 保持 | 保持 | `imp.no_conflict` | 否 | 2200 ms | 未发现授权冲突 / No conflict found |
| `compliance.unknown` | 保持 | 保持 | `imp.undetermined` | 否 | 2200 ms | 授权无法判断 / License undetermined |
| `system.disconnected` | 不入队 | — | — | — | — | — |

- **开场**：`introBefore` 的条目先播放 `fish.batch_entrance`（约 1333 ms，不超过 Requirement 11.9 的 1500 ms），再播放本条脚本；若本条脚本本身以 fall-roll 入场开头（`research.completed` / `research.failed`），两段合并为一次入场。开场计入该条目的演出时长。纵向切片中，刷新后用户已显式重新选择 TEST、处于 Playable_State 时，释放到 `review.rejected` 脚本开始约 250 + 1333 ms，满足 Requirement 17.3 的 3 秒时限。
- **Burn_Effect**：Canvas 火花与纸灰粒子在炉膛中心爆发约 1200 ms，纸张道具经 CSS 滤镜变暗、缩小、消失。它只是渲染层组件，不调用任何引擎命令。
- **Chimney_Spark**：烟囱顶边每约 1.5 秒冒出一颗低透明度的金色火星，没有声音。
- **默认状态**（`DEFAULT_BOARD`）：`fish.idle`、`penguin.doze`（Zzz）、`imp.doze`（Zzz）；小z狐与小肥龙由各自的派生函数决定。

## 素材隐私与同步管线

### `npm run assets:sync`（`scripts/assets-sync.mjs`）

1. 读取 `handoff-assets/asset-manifest.json`。
2. 只处理 `file` 以 `assets/` 开头的条目；`reference/` 条目一律跳过。
3. 对每个文件计算 SHA-256 并比较字节数；一致时复制到 `public/assets/<去掉 assets/ 前缀的相对路径>`，保持目录结构，使 `atlas.json`、`penguin-rig.json` 与图片仍相邻。
4. 文件缺失或校验不符时不复制、不寻找替代文件，在输出中列出；只要有一项失败，脚本以非零退出码结束，但已通过校验的文件照常复制。前端对未复制的文件显示占位。
5. 已存在且哈希一致的目标文件跳过，不覆盖。
6. 起步包清单之外由用户另行放入 `handoff-assets/` 的文件，登记在 `scripts/assets-supplement.json`（源文件名、目标路径、字节数、sha256），按同样规则校验后复制。目前只有 `rest-girl-seated.png` → `characters/small-fish/rest/rest-girl-seated.png`。

小肥龙 wake/pull/read 完整 RGBA 序列已制作并获准，独立归档且不在轻量 starter 中；reference 目录仅有参考帧和 manifest。本轮不上传/导入序列。待用户安排导入后，按 `public/assets/characters/dragon/{wake,pull,read}/frames/` 绑定并校验 manifest；runtime 成功验证前保持真实睡姿并显示动作占位徽标；pull/read 保持既有锚点 (530,352)，wake 使用单独的睡窝映射锚点（待校准，不套用睡姿坐标）。

### 校准用参考帧

校准叠层需要参考关键帧，但它们不能进入构建产物。方案：在 `vite.config.ts` 中注册一个只在 `command === 'serve'` 时生效的小插件，把 `handoff-assets/reference/` 映射到开发服务器的 `/__calibration__/` 路径。`vite build` 不会包含这些文件，产品绑定也不允许引用这个路径。

### `.gitignore` 计划

工作区当前不是 git 仓库，初始化仓库时须在首次提交前加入以下内容：

```gitignore
node_modules/
dist/
coverage/
# 私有素材起步包（README：不得公开发布；美术授权未复核）
handoff-assets/
*.zip
# 由 assets:sync 生成的素材副本
public/assets/**
!public/assets/.gitkeep
# 真实历史快照可能含未公开的研究链接，默认不提交
public/replay/snapshot.json
```

`.kiro/` 必须提交（spec 与使用记录是评分重点）。部署公开站点同样会公开 `public/assets/` 中的素材，部署不在本轮范围内，美术授权复核前不应部署。

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

本功能的核心是纯逻辑：事件契约解析、去重、FIFO 队列、缓冲释放、番茄钟时间计算、档案查询与来源展示规则，输入空间大（任意字符串、事件序列、时间点、刷新时机），适合属性测试。场景渲染、动画观感、布局与真实后端连接不做属性测试，改用组件示例、集成测试与手动校准（见"Testing Strategy"）。

以下属性在 prework 分析后做了合并：同一函数的多条验收标准合成一条属性，被其他属性蕴含的不再单列。除特别说明外，"刷新"指在测试中 `dispose()` 当前引擎，再用同一份假存储新建引擎。

### Property 1: 解析与序列化往返

*For any* 合法的 AgentEvent（覆盖 16 种 EventType、7 种 verdict、4 种 license_source，可选字段随机缺省，字符串含任意 Unicode 与边界长度 1、128、2000），`parseAgentEvent(printAgentEvent(e))` 都应成功，且结果与 e 等价：必填字段完全相等，存在的可选字段存在且相等，缺省的可选字段仍缺省；`printAgentEvent(e)` 的 JSON 中不出现缺省可选字段的键。

**Validates: Requirements 4.6, 4.7**

### Property 2: 合法输入解析保真

*For any* 满足契约的原始 JSON 对象（可附加任意契约外字段，timestamp 使用 `Z` 或 `±HH:mm` 等不同时区写法与 0–9 位小数秒），解析结果都应成功，type、verdict、license_source 原样保留、不被映射为其他取值，契约字段值与输入相等，未提供的 license_spdx、compliance_note、license_source 在结果中仍缺省，结果对象不含任何契约外字段。

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.9, 4.10**

### Property 3: 非法输入被拒且无副作用

*For any* 合法原始事件经过一次随机破坏（删除必填字段、改变字段类型、event_id 为空或超过 128 字符、message 超过 2000 字符、type/verdict/license_source 取非法值或改变大小写、timestamp 去掉时区、破坏 artifact 内字段、改为非 JSON 文本、数组或 null）后交给 `ingestRaw`，结果都应为 `unparseable`，错误的 `path` 指向被破坏的字段（JSON 整体非法时为 `$`），Archive_Store、Pending_Batch、Director_Queue 保持不变，系统日志恰好新增一条"无法解析"条目，其 `rawPreview` 等于原始数据的前 2000 个字符；之后提交的合法事件照常被接收。

**Validates: Requirements 4.5, 4.8**

### Property 4: Data_Source 只由适配器决定

*For any* 合法事件（载荷中的 `is_replay` 任取 true 或 false）经任一适配器接收后，存档记录的 dataSource 应为：Live_Adapter → `live`；Test_Adapter → `test`；Replay_Adapter → 事件带 artifact 且 `source_url.trim()` 为空时为 `test` 并带 `replay_missing_source_url` 降级标记，否则为 `replay`。刷新或切换 Connection_Mode 后，已存记录的 dataSource 不变。

**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5**

### Property 5: 接收幂等

*For any* 事件序列 S（可含重复 event_id，可来自不同适配器，同一 event_id 的后续副本可以有不同载荷），先接收 S 再接收一次 S（两次之间可以插入一次刷新），Archive_Store、Pending_Batch、Director_Queue 与 Event_Log 的内容都应与只接收一次 S 时相同，且每个 event_id 对应的 Archive_Record 都是首次接收时写入的那一条。

**Validates: Requirements 6.11, 7.14, 8.2, 8.3, 17.8**

### Property 6: 先存档后路由，路由互斥

*For any* 事件序列与穿插其中的番茄钟模式切换和 Focus_Quiet_Toggle 切换，对每条新存档的事件：假存储的写入日志中该事件的 `hearth.v1.archive` 写入都早于任何 `hearth.v1.pending` 或 `hearth.v1.queue` 写入；`system.disconnected` 既不进入 Pending_Batch 也不进入 Director_Queue；其他事件在"Focus 且静默开关开启"时只进入 Pending_Batch，否则只进入 Director_Queue。每一步的快照都满足 `chimneySpark === (pending.length > 0)`。

**Validates: Requirements 8.1, 11.1, 11.2, 11.7, 11.8**

### Property 7: 存档持久化往返与部分损坏恢复

*For any* 接收序列，刷新后恢复的 Archive_Store 都应与刷新前的记录逐条深度相等、数量相同、顺序相同；*for any* 对持久化存档中随机若干条记录的破坏，恢复结果应等于未被破坏的记录按原顺序组成的列表，并且当且仅当至少丢弃一条时出现 `archive_partial_restore` 提示。

**Validates: Requirements 8.4, 8.9**

### Property 8: FIFO 与至多一次（跨刷新）

*For any* 操作序列（入队含重复与已演出的 event_id、推进假时钟、场景切换与转场、番茄钟模式与静默开关切换、选择连接模式（含 null / IDLE）、在任意时刻包括演出中途刷新），应同时满足：任一时刻至多一条演出在播放；不处于 Playable_State 时不开始新演出；每次刷新后连接模式为 null（IDLE），在出现显式选择 TEST（或其他来源）的操作之前不开始任何演出；完整演出的 event_id 序列没有重复，且等于"去重并去掉已演出者之后的入队序列"的前缀；每条演出开始前，上一条完成的 event_id 已写入持久化的 Played_Ledger 并已从持久化队列移除；演出中途刷新的事件仍在持久化队列队首、不在 Played_Ledger 中，并在用户显式重新选择来源、处于 Playable_State 后从头播放；Played_Ledger 中的 event_id 在任意次数刷新后都不再开始演出。

**Validates: Requirements 1.9, 9.1, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10**

### Property 9: 最短演出时长

*For any* 配置值 c（任意数值，包括负数、NaN、±Infinity 与缺省）和任意脚本自然时长 n，`effectiveMinDuration(c)` 在 500 ≤ c ≤ 10000 时等于 c、否则等于 2000，且实际演出时长等于 `max(n, effectiveMinDuration(c))`。

**Validates: Requirements 9.2**

### Property 10: 缓冲释放保序且恰好一次

*For any* Pending_Batch 内容（可含已在 Played_Ledger 或已在队列中的 event_id，可经历刷新）与任一释放路径（Focus 倒计时结束、手动切换到休息或 Idle、重载时 Focus 已过期、重载后处于 Release_Phase 且缓冲非空、Focus 中关闭静默开关），释放后 Pending_Batch 应为空，Director_Queue 新增部分等于缓冲条目按 seq 升序、去掉已演出与已在队列中的 event_id 并去重后的序列；新增至少 1 条时恰好第一条带 `introBefore`，新增 0 条时不产生入场演出。刷新前后（释放之前）恢复的缓冲与刷新前相同，已演出者除外。

**Validates: Requirements 9.9, 11.4, 11.5, 11.6, 11.9, 11.10**

### Property 11: 番茄钟剩余时间显示

*For any* 阶段结束时间 `endsAt` 与当前时刻 `now`（now ≤ endsAt，阶段长度不超过 25 分钟），`remainingSeconds` 与 `(endsAt - now) / 1000` 的差都小于 1 秒，`formatMmSs` 输出匹配 `^\d{2}:\d{2}$` 且换算回秒数后等于 `remainingSeconds`；阶段起点的显示值分别为 `25:00`、`05:00`、`15:00`。

**Validates: Requirements 10.2**

### Property 12: 番茄钟转换与手动切换

*For any* 番茄钟状态与时刻：`tick` 在到达或超过 endsAt 时把 Focus 转为 Short_Break（新 endsAt = now + 5 分钟），把 Short_Break 或 Long_Break 转为 Idle，未到期时状态不变；*for any* 原状态、目标模式 m 与时刻 now，`selectMode(m, now)` 对计时模式得到 `endsAt = now + DURATION_MS[m]`，对 Idle 不含 endsAt；当且仅当从 Focus 转到非 Focus 模式时报告 `focus_released`。

**Validates: Requirements 10.3, 10.4, 10.9**

### Property 13: 番茄钟恢复

*For any* 存储内容（合法记录、随机损坏的字符串或缺失）与重载时刻 now，`restorePomodoro` 的结果应为：Focus 未过期 → 原 Focus 与原 endsAt；Focus 已过期 → Short_Break，endsAt = now + 5 分钟，且 `releaseOnBoot` 为 true；Short_Break 或 Long_Break 未过期 → 原状态；休息已过期、Idle、损坏或缺失 → Idle 且无 endsAt。恢复后写回存储的记录再次恢复（同一 now）得到相同状态。

**Validates: Requirements 10.5, 10.6, 10.7, 10.11**

### Property 14: 场景切换锁

*For any* 场景请求与时间推进的交错序列，转场期间的请求都不改变 SceneState，也不在转场结束后补执行；每次转场结束时的场景等于发起该次转场的目标；目标等于当前场景的请求不产生转场。

**Validates: Requirements 1.5, 1.6**

### Property 15: 诚实状态区分

*For any* 类型属于 `research.empty`、`research.blocked`、`research.unknown`、`review.blocked`、`compliance.unknown` 的存档记录（artifact 内容任意），`scriptFor` 产生的事件专属步骤（不计入批次开场入场）中，每个角色的动作标识与气泡文案键都不出现在 `research.failed` 和 `review.rejected` 脚本的事件专属步骤中，且 `burn` 为 false；三种 `compliance.*` 类型产生的 Imp_Auditor 动作标识与气泡文案键两两不同。

**Validates: Requirements 12.5, 12.6, 12.7, 12.12, 12.13, 12.15, 13.8**

### Property 16: 焚烧仅限拒稿且不改档案

*For any* 存档记录，`scriptFor(record).burn` 为 true 当且仅当其类型为 `review.rejected`；*for any* 事件序列与时间推进（包括多次 Burn_Effect 演出与刷新），每条已存在的 Archive_Record 在整个过程中保持深度相等，verdict 为 `rejected` 的记录仍保留 title、summary、source_url、verdict 与 verdict_reason；Archive_Store 只会因 Event_Ingest 新存档而增长。

**Validates: Requirements 8.5, 8.7, 12.9, 12.10, 12.11, 12.15**

### Property 17: 演出衔接

*For any* 演出序列，每条演出结束时：若队列为空，角色板等于 `DEFAULT_BOARD`；若队列非空，角色板等于 `applyScript(当前角色板, 下一条脚本)`，未被下一条脚本涉及的角色保持原姿态。特别地，非 `compliance.*` 演出期间 Imp_Auditor 的状态等于该演出开始时的状态。

**Validates: Requirements 12.16, 13.9**

### Property 18: 小z狐只由连接状态决定

*For any* 引擎快照（任意 Connection_Mode、Live 状态、番茄钟模式、静默开关、队列、当前演出与 Pending_Batch），Fox_Guard 处于挡炉状态当且仅当 Connection_Mode 为 LIVE 且 Live_Adapter 处于断线状态；其余情况一律为不挡炉的默认状态。

**Validates: Requirements 6.4, 12.19**

### Property 19: 断线事件与退避序列

*For any* 假 EventSource 操作序列（onopen、onerror、心跳消息、事件消息、0–120 秒的时间推进、`reconnectNow`），应同时满足：产生的 `system.disconnected` 数量等于从"已连接"或"连接中"进入"断线"的次数，且 event_id 两两不同；"已连接"转入"断线"当且仅当出现 onerror 或连续 30 秒没有任何消息；断线期间相邻自动重连尝试的间隔依次为 5、10、20、40、60、60…秒；onopen 或 `reconnectNow` 之后退避序列从 5 秒重新开始。

**Validates: Requirements 6.2, 6.3, 6.8, 6.9**

### Property 20: 卷轴列表与事件历史

*For any* 存档记录集合（可含同一 Artifact_Key 的多条记录、相同 timestamp、无 artifact 的记录），`listScrolls` 为每个出现过的 Artifact_Key 恰好生成一个卷轴，展示该 key 下 seq 最大的记录，排序为 timestamp 从新到旧、相同时按 run_id 再按 candidate_id 字典序；`historyOf(key)` 返回该 key 的全部记录并按 seq 升序。

**Validates: Requirements 14.4, 15.1**

### Property 21: 档案筛选完整性

*For any* 卷轴集合与 Data_Source 筛选条件，7 个单一 verdict 筛选结果的数量之和等于"全部"筛选结果的数量，每个卷轴恰好出现在一个单一 verdict 结果中；任一组合筛选的结果恰好是同时满足 verdict 条件与 Data_Source 条件的卷轴。

**Validates: Requirements 15.3, 15.4, 15.5**

### Property 22: 卷轴标记互斥

*For any* 卷轴与 Played_Ledger，`scrollMark` 在展示记录未演出时为 `awaiting`，在已演出且 verdict 为 `rejected` 时为 `burned`，其余为 `none`；`burned` 与 `awaiting` 永不同时出现。

**Validates: Requirements 15.6, 15.7**

### Property 23: 书架与书桌绑定

*For any* 存档与 Played_Ledger，`shelfScrolls` 恰好返回 verdict 为 `accepted` 且展示记录已演出的卷轴；`deskScroll` 返回展示记录已演出的卷轴中 seq 最大的一个，不存在时返回 null。

**Validates: Requirements 14.11**

### Property 24: 字段显示不编造

*For any* ResearchArtifact（各字段可为任意字符串、仅含空白或缺省）与任意界面语言，`toProvenanceView` 恰好产生 12 个字段项；每个字段项要么是该字段的原文（逐字相等，不截断、不翻译），要么在原值缺失或 `trim()` 为空时为"未提供"，绝不出现来自其他字段的内容、推断值或默认值；字段缺失不会改变 verdict 的显示。

**Validates: Requirements 3.7, 5.11, 5.12, 13.1, 13.6, 14.3, 14.8**

### Property 25: 授权徽章决策

*For any* license_spdx（任意字符串、仅空白或缺省）与 license_source（4 种取值或缺省），`licenseBadge` 的结果符合"来源详情视图模型"一节的决策表；结果中出现的 SPDX 文本只能是输入 license_spdx 的原文；`unknown` 结果不含任何 SPDX；license_source 为 `unknown` 时永远不会得到 `no_license`（即不会显示 `none` 的文案）。

**Validates: Requirements 13.2, 13.3, 13.4, 13.5, 14.8**

### Property 26: 来源链接安全分类

*For any* 字符串 u，`classifySourceUrl(u)` 在 `u.trim()` 为空时为 `not_provided`；在 `u.trim()` 匹配 `/^https?:\/\//i` 时为 `link` 且显示文本等于原文；其余情况（包括 `javascript:`、`data:`、`ftp://` 与无协议文本，任意大小写与前导空白）为 `invalid` 且显示文本等于原文。

**Validates: Requirements 14.5, 14.6**

### Property 27: 回放顺序与摘要计数

*For any* Replay_Snapshot 数组（有效与无效条目混合，timestamp 使用不同时区写法表示相同或不同时刻，部分 event_id 已在档案中或在快照内重复），Replay_Adapter 发出的事件序列等于有效事件按时刻升序的稳定排序；回放摘要满足：发出数等于有效事件数，校验失败数等于无效条目数，两者之和等于数组长度，重复跳过数等于发出事件中被 Event_Ingest 判为重复的数量。

**Validates: Requirements 7.7, 7.9, 7.11**

### Property 28: 日志派生与排序

*For any* 存档记录与系统条目集合（可含相同 receivedAt），`buildLog` 为每条存档记录恰好生成一条事件条目、为每条系统条目恰好生成一条系统条目，按 receivedAt 降序、相同时 seq 降序排列；刷新后由恢复的数据重建的日志与刷新前相同（已成功保存的系统条目范围内）。

**Validates: Requirements 8.6, 16.3, 16.8**

### Property 29: 初始语言决定

*For any* 存储值（任意字符串或缺失，或存储不可用）与浏览器语言列表，`resolveInitialLanguage` 在存储值恰为 `zh-CN` 或 `en` 时返回该值，否则在首选语言以 `zh` 开头时返回 `zh-CN`、其余返回 `en`。

**Validates: Requirements 3.6**

### Property 30: 文案缺失回退

*For any* 两种语言的部分字典与查询序列，翻译函数在当前语言有该键时返回当前语言文案；只在另一语言有时返回另一语言文案；两者都没有时返回键名本身；每个"键 + 语言"组合在一次会话中至多警告一次。

**Validates: Requirements 3.8, 3.9**

### Property 31: 素材清单校验

*For any* 挂载位列表（随机重复的 slotId、随机路径），`validateManifest` 把所有共享同一 slotId 的条目标为 `duplicate_id`，把路径不以 `public/assets/` 开头的条目标为 `invalid_path`，其余为 `ok`，结果与朴素模型一致，每个问题挂载位只警告一次。

**Validates: Requirements 2.8**

### Property 32: 素材绑定诚实性

*For any* 清单中的 State_Binding 或场景图层挂载位，以及任意加载状态映射与有效性映射，`resolveRender` 应满足：挂载位无效或其源状态不是 `ok` 时得到与该挂载位 box 相同的 `pose_placeholder`；源可用但 `motion` 序列不可用时得到包裹真实姿态的 `motion_placeholder`；其余情况得到 sprite 或 sequence 指令。输出中的每个 URL 都来自该绑定自身的 `sourceId` 或 `motion.sourceId`；每个挂载位的结果只取决于自身相关源的状态；所有 Asset_Source 路径都不包含 `reference/` 或 `__calibration__`。

**Validates: Requirements 1.8, 2.2, 2.3, 2.4, 2.5**

## Error Handling

### 原则

1. **诚实失败。** 失败只以真实状态呈现：连接问题由小z狐表达，存储问题由 Status_Notice 表达，数据问题记入 Event_Log 系统条目。不伪造事件、不用测试数据顶替真实数据、不把未知显示成失败或拒稿。
2. **不打扰。** 全程没有弹窗、模态框、Toast、声音或红色错误条（Requirement 6.5、11.3）。开发者信息只输出到浏览器控制台。
3. **局部降级。** 单个素材、单个图层、单条事件出错只影响自身，引擎、其他图层与 HUD 照常运行。
4. **数据优先。** 任何错误路径都不删除或修改已存的 Archive_Record。

### 错误场景

| 场景 | 检测 | 处理 | 用户可见 | 需求 |
|---|---|---|---|---|
| 事件 JSON 非法或字段不合规 | Event_Parser 返回 ParseError | 不存档、不入缓冲或队列，追加"无法解析"系统条目，继续处理后续事件 | Event_Log 系统条目 | 4.5、4.8 |
| 重复 event_id | `archive.has(eventId)` | 丢弃，保留首次记录，不写日志 | 无 | 8.2 |
| 启动时 localStorage 不可用（隐私模式、被禁用） | 探测读写测试键抛错 | 改用 MemoryStorage，`available = false` | Status_Notice：本地保存不可用，刷新会丢失记录 | 8.8 |
| 写入配额已满或写入抛错 | `save()` 返回 false | 内存数据保留；archive 设 `archiveDirty`，下次变化重写全部；Played_Ledger 失败时本会话内仍不重演 | Status_Notice（存档）或系统条目（缓冲、队列、账本） | 8.8、9.11、11.11 |
| 存档部分无法解析 | 逐条校验 | 恢复可解析记录，丢弃其余 | Status_Notice：部分存档未能恢复 | 8.9 |
| 队列或缓冲中的条目在存档中找不到对应记录 | 恢复时交叉检查 | 丢弃该条目并追加系统条目；不凭空重建记录 | Event_Log 系统条目 | 8.4、9.7 |
| schema 版本不符 | 外层 `schema !== 1` | 视为损坏，按各键的损坏规则处理 | 同上 | 8.9、10.11、11.12 |
| 番茄钟记录损坏 | `restorePomodoro` 解析失败 | 进入 Idle 并写回 | 无 | 10.11 |
| LIVE `onerror`（含 CORS 拒绝、DNS、TLS、服务休眠） | EventSource `onerror`，浏览器不提供原因 | 关闭连接，发出一条 `system.disconnected`，按退避重连 | 小z狐挡炉；连接面板显示断线与倒计时 | 6.3–6.8 |
| LIVE 30 秒无任何消息 | 静默计时器 | 同上，原因代码 `silence_timeout` | 同上 | 6.2、6.3 |
| LIVE 30 秒未打开 | 打开计时器 | 同上，原因代码 `open_timeout` | 同上 | 6.3 |
| LIVE 消息无法解析 | Event_Parser | 记系统条目；该消息仍重置静默计时器 | Event_Log | 4.5、6.2 |
| 快照不存在、HTTP 非 2xx、不是 JSON、不是数组或没有一条事件通过校验 | 用户主动选择 REPLAY 时的预检（`fetchText` 与解析结果）；启动时不检测 | 预检返回 `no_snapshot`，不切换连接模式（保持 IDLE 或当前模式），不发事件，不使用测试数据 | Status_Notice：暂无真实历史快照 | 5.10、7.8 |
| 快照部分条目无效 | 逐条解析 | 跳过无效条目并各记一条系统条目，摘要中计数 | 回放摘要 | 7.9、7.11 |
| 回放中途切换模式 | `stop()` | 取消剩余待发事件；已发事件保留；不生成摘要 | 无 | 5.9 |
| 素材文件不存在、加载失败或 10 秒超时 | 加载器 | 该挂载位显示姿态占位 | 占位标注 | 2.3 |
| 素材尺寸与登记不符 | 加载完成后比较 naturalWidth/Height | 视为缺失，控制台警告 | 占位标注 | 2.3、2.4 |
| atlas 或 rig 描述文件缺失、非法或缺少所需 cell | 加载器解析描述文件 | 依赖该描述文件的绑定显示姿态占位 | 占位标注 | 2.3 |
| 帧序列有任何一帧缺失或解码失败 | 全部帧加载结果 | 整段视为缺失，显示动作占位徽标，不跳帧播放 | 动作占位徽标 | 2.3、2.4 |
| 清单 slotId 重复或路径无效 | `validateManifest` | 视为缺失，控制台警告一次 | 占位标注 | 2.8 |
| 文案键缺失 | 翻译函数 | 回退到另一语言或键名，控制台警告一次 | 回退文案 | 3.8、3.9 |
| 图层或面板渲染异常 | React ErrorBoundary | 该层显示占位或隐藏，其余照常；引擎不受影响 | 该层占位 | 1.8 |
| 动画未完成或被浏览器节流 | 不依赖动画回调 | 演出完成仍由 Scheduler 按时长判定 | 无 | 9.2、9.3 |
| 标签页在后台导致定时器延迟 | 时间一律由 `clock.now()` 与 endsAt 计算 | 恢复前台后立即按当前时刻追赶状态（番茄钟转换、退避到期） | 无 | 10.2 |
| 不安全的 source_url | `classifySourceUrl` | 纯文本显示并标注"链接无效"，从不生成 `href` | 标注 | 14.6 |
| 演出中离开主客厅 | Playable_State | 当前演出播完，后续保留在队列 | 无 | 1.9 |
| 档案室中龙动作播放时离开档案室 | 场景变化 | 停止序列，龙回到睡姿，底图换回 `archive.png` | 无 | 12.14 |
| 多个标签页同时打开 | 本轮不检测 | 单标签页假设，写入可能互相覆盖；文档说明 | 无 | — |

## Testing Strategy

### 工具与约定

- **测试框架**：Vitest，单次执行命令 `npm test`（即 `vitest --run`），不使用 watch 模式；任一断言失败时以非零退出码结束（Requirement 17.6）。
- **属性测试库**：fast-check，不自行实现属性测试框架。`tests/setup.ts` 中调用 `fc.configureGlobal({ numRuns: 100 })`，每条属性至少运行 100 次；模型类属性（Property 8、10、19）使用 `fc.commands` 生成操作序列。
- **组件测试**：@testing-library/react + jsdom。
- **一条属性对应一个属性测试**。每个测试用注释标注所对应的设计属性，格式为：

```ts
// Feature: hearth-of-ideas-web-prototype, Property 8: FIFO 与至多一次（跨刷新）
```

- **目录**：`tests/properties/*.property.test.ts`、`tests/unit/`、`tests/components/`、`tests/integration/`。
- **测试替身**（`tests/fakes/`）：
  - `FakeClock` + `FakeScheduler`：手动推进时间，按到期顺序执行回调。
  - `MemoryStorage`：记录每次写入的键与顺序，可按键注入写入失败或预置损坏内容。
  - `FakeEventSource`：手动触发 `onopen`、`onerror` 与具名或未命名消息，记录 `close()`。
  - `fakeFetchText`：返回预设快照、404 或网络错误。
- **生成器**（`tests/arbitraries/`）：`arbAgentEvent`、`arbRawEvent`（含契约外字段与多种时区写法）、`arbCorruption`（Property 3 的破坏算子）、`arbArchiveRecords`、`arbSnapshot`、`arbEngineOps`（入队、推进时间、场景切换、番茄钟切换、开关切换、选择连接模式（含 null / IDLE）、刷新；生成的刷新之后连接模式为 IDLE，直到出现显式的选择连接模式操作）。

### 属性测试

上节 Property 1–32 各实现为一个属性测试，全部在 Node 中运行，不访问网络与 DOM。刷新语义统一由"`dispose()` 后用同一 MemoryStorage 重建引擎"模拟。

### 单元与示例测试

单元测试只覆盖属性测试不便表达的具体例子、边界与错误路径，避免与属性测试重复：

- 场景：启动总在 `main`（1.1）；转场在 1000 ms 内完成（1.3、1.4）；返回主客厅后 1000 ms 内开始队首演出（1.10）。
- 清单：每个 CharacterStateId 与每个场景图层恰好一个挂载位、slotId 唯一（2.1）；加载器 10 秒超时（假时钟）。
- 字典：zh-CN 与 en 键集合相等、值非空（3.1）。
- 测试数据集一致性：每条事件通过解析；7.1 四种结局与 7.2 六种类型齐全；title 或 summary 含"测试样例 / Test sample"；`source_url` 只用示例域名或空字符串；两个 Test_Scenario 内容正确（5.6、7.1–7.4）。
- 连接：选择 LIVE 后工厂调用一次、onopen 后已连接（6.1）；`reconnectNow` 立即重连（6.7）；断线中切到 TEST 后 10 分钟内不再重连（6.10）；模式切换停旧启新（5.9）。
- 回放：启动后不调用 `fakeFetchText`，直到用户选择 REPLAY；无快照（5.10）；全部无效（7.8）；选择 REPLAY 时快照无效，连接模式保持不变；间隔 1000 ms（7.6）；回放中重复点击无效（7.10）；摘要是否显示为 Status_Notice（7.12）；IDLE 下禁用、LIVE 下禁用（7.13）。
- 存储失败：archive 写入抛 QuotaExceededError 后重试写入全部记录（8.8）；played 写入失败本会话不重演（9.11）；pending 写入失败保留内存并记系统条目（11.11）；静默开关缺失、损坏、为 false 三种恢复（11.12）。
- 角色脚本：`DEFAULT_BOARD`（12.1）；`research.started`、`research.progress`、`research.completed`、`research.failed`、`review.started`、`review.accepted`、`review.revision_requested` 的步骤顺序与道具（12.2–12.4、12.8、12.9、12.11）；批次开场入场时长不超过 1500 ms（11.9）；`dragonPose` 进入与离开档案室（12.14）。

### 组件测试

- 两个场景在打开全部面板后都不含 `input[type=text]`、`textarea` 或 `contenteditable`（1.2）。
- 循环效果组件在不同番茄钟与队列快照下都已挂载（1.7）。
- 姿态占位显示角色名、状态名与挂载位标识，状态变化后更新；场景占位显示场景名与图层名（2.6、2.7、12.18）。
- 语言切换：代表性文案切换；切换时引擎快照不变、当前演出的 key 不变、抽屉保持打开（3.2–3.4）。
- Data_Source 标签出现在抽屉、日志条目、卷轴与气泡上，三种颜色类名不同；顶栏在页面加载时显示 IDLE · No source，只有用户显式选择后才显示 LIVE / REPLAY / TEST；TEST 入口只在开发构建（`import.meta.env.DEV`）中出现，生产构建中不渲染（5.7、5.8）。
- 断线快照下没有 `role="alert"` / `alertdialog` 或 Toast 节点；点击木牌打开连接面板，重连成功后面板关闭（6.5、6.6、6.9）。
- Pomodoro_HUD 单一高亮、Idle 不显示数字；Dock 按钮切换 HUD 与日志显隐且不改变引擎状态（10.1、10.8、10.10、16.1、16.2、16.5、16.6）。
- 抽屉：连续点击两个卷轴只存在一个抽屉且显示后者（14.1）；日志条目打开抽屉（14.2）；`https://` 链接带 `target="_blank"` 与 `rel="noopener noreferrer"`，`javascript:alert(1)` 渲染为纯文本且没有 `href`（14.5、14.6）；关闭按钮与 Esc（14.7）；超长字段完整出现在 DOM 中（14.10）；空档案时点击书桌显示提示且不打开抽屉（14.9）。
- 档案目录：筛选选项与默认值、空状态、语言切换后标签变化且筛选保持（15.2、15.8–15.10）；无 artifact 的日志条目不可点击、空日志显示空状态（16.4、16.7）。
- 小恶魔说明面板列出 4 类典型授权冲突（13.7）。

### 纵向切片集成测试（Requirement 17）

`tests/integration/vertical-slice.test.ts` 在 Node 中使用 FakeClock、FakeScheduler 与同一个 MemoryStorage，按以下步骤执行，每一步都断言引擎快照与存储内容：

1. 新建引擎，Connection_Mode 设为 TEST（开发者显式选择），选择 Focus，静默开关保持开启。
2. 选择 `focus_rejection` 并回放：Archive_Store 与 Pending_Batch 中各恰好一条 `test-focus-rejection-0001`；`chimneySpark` 为 true；`current` 为 null；场景仍为 `main`；`notice` 中没有回放摘要（17.1、7.12）。
3. 刷新（`dispose()` 后用同一存储重建）：`connection.mode === null`（IDLE），没有调用 `fakeFetchText`、没有创建 EventSource；番茄钟仍为 Focus；档案与缓冲各一条；Played_Ledger 不含该 id；`chimneySpark` 为 true。然后显式重新选择 TEST 与 `focus_rejection` 场景，推进 10 秒后仍无演出（17.2）。
4. 再次回放 `focus_rejection`：摘要的重复跳过数为 1，档案、缓冲、队列都没有新增（17.8）。
5. 手动切换到 Short_Break：缓冲为空，队列队首为该事件且 `introBefore` 为 true，`chimneySpark` 在 1 秒内变为 false（17.7）。
6. 分支 A（演出中途刷新）：推进到演出开始后、完成前刷新；断言 `connection.mode === null`（IDLE），推进时间后没有任何演出开始，事件仍在持久化队列队首、不在缓冲与 Played_Ledger 中、`chimneySpark` 为 false；随后显式重新选择 TEST，在可播放状态下从头完整播放一次（17.9）。
7. 推进到演出开始：开始时间不晚于释放后 3 秒；脚本 `burn` 为 true，企鹅动作标识为 `penguin.toss_burn`（17.3）。
8. 推进到演出完成：Played_Ledger 与存储都包含该 id，队列为空；Archive_Record 与第 2 步时深度相等（17.7）。
9. 刷新：先断言 `connection.mode === null`（IDLE）且推进时间后没有演出；再显式重新选择 TEST，依次切换 Focus、Short_Break、Long_Break、Idle 各推进一段时间：该事件都不再开始演出（17.4）。
10. 进入档案室：`listScrolls` 中该 Artifact_Key 只有一个卷轴，`scrollMark` 为 `burned`；`toProvenanceView` 中 title、summary、source_url、verdict_reason 与载荷逐字相等，verdict 为 `rejected`，Data_Source 为 `test`（17.5）。

另有一个组件级冒烟测试，用第 10 步的数据渲染 ArchiveCatalog 与 ProvenanceDrawer，检查焚毁标记、TEST 标签与四个原文字段出现在 DOM 中。

### 冒烟与脚本测试

- `npm test` 本身即 Requirement 17.6 的冒烟检查。
- `assets:sync` 在临时目录上测试：哈希一致的文件按相对路径复制，`atlas.json` 与 `penguin-rig.json` 与图片相邻；哈希不符或缺失的文件不复制且退出码非零；`reference/` 条目一律跳过；目标已存在且一致时不覆盖。
- 静态检查：产品代码中所有 Asset_Source 路径都不包含 `reference/`（Property 32 也覆盖）。

### 手动检查（不自动化）

- 开发服务器加 `?calibrate=1`：逐项校准热点、锚点、遮挡多边形、小肥鱼两张图集的缩放、企鹅 rig 头部偏移，并用参考关键帧核对龙序列的放置。
- `prefers-reduced-motion: reduce` 下的转场、粒子与入场替代方案。
- 浏览器实际观感：炉火、雨、火星、焚烧、盖章、道具飞行。
- 真实 LIVE 端点（若后端可用）：CORS、心跳格式、断线与重连表现。
- 素材到位后的替换（Requirement 2.9）：把文件放到登记路径并刷新。

### 需求覆盖

| 需求 | 主要设计位置 | 测试方式 |
|---|---|---|
| 1 双场景 | Scene_Manager、场景组件、图层栈 | Property 14、8、32；单元；组件 |
| 2 素材挂载位 | 素材层、素材清单与状态绑定 | Property 31、32；单元；组件；手动 |
| 3 中英文 | I18n_Module | Property 24、29、30；单元；组件 |
| 4 事件契约 | Event_Parser / Printer | Property 1、2、3 |
| 5 数据来源 | 适配器、Event_Ingest、DataSourceTag | Property 4、24；单元；组件 |
| 6 LIVE 与小z狐 | Live_Adapter、`foxPose` | Property 5、18、19；单元；组件；手动 |
| 7 回放 | Replay_Adapter、Test_Adapter、测试样例数据集 | Property 5、27；单元 |
| 8 接收与存档 | Event_Ingest、Archive_Store、持久化 | Property 5、6、7、16、28；单元 |
| 9 FIFO 队列 | Director_Queue、Played_Ledger | Property 8、9、10；单元 |
| 10 番茄钟 | Pomodoro_Timer、Pomodoro_HUD | Property 11、12、13；组件 |
| 11 静默缓冲 | Pending_Batch、ChimneySpark | Property 6、10；单元；组件 |
| 12 角色状态机 | Character_State_Machine、演出编排 | Property 15、16、17、18；单元；组件 |
| 13 授权合规 | `licenseBadge`、ImpInfoPanel | Property 15、17、24、25；组件 |
| 14 来源抽屉 | `toProvenanceView`、ProvenanceDrawer | Property 20、23、24、25、26；组件 |
| 15 档案检索 | `archive-query`、ArchiveCatalog | Property 20、21、22；组件 |
| 16 Dock 与日志 | Dock、EventLogPanel、`buildLog` | Property 28；组件 |
| 17 纵向切片 | 全部引擎模块 | 纵向切片集成测试 |

## 需求待同步调整（需用户确认）

以下各项来自真实素材与设计推敲，与 `requirements.md` 的字面表述有出入。本轮未修改 `requirements.md`，设计按右列方案实现；用户确认后再同步需求文档。

| # | 涉及需求 | 现状与冲突 | 设计采用的方案 / 建议的需求改法 |
|---|---|---|---|
| 0 | 引言"素材状态" | 引言写着 `handoff-assets/` 只有一个未同步完成的文件、不可使用；现已核验：ZIP 哈希一致，23 个文件齐全，清单 21 条全部吻合 | 改写素材状态段落，写明已核验的素材范围、私有不公开发布、美术授权未复核 |
| a | 2.1、2.4 | 要求"每个角色状态一个挂载位"且"不用同一角色其他状态的文件代替"；实际交付的是图集（小肥鱼两张共 24 帧）与骨骼拆件（企鹅 4 个部件），多个状态必须共享同一文件 | 引入 Asset_Source 与 State_Binding 两层：每个状态仍有唯一 slotId，但可以引用共享的源文件中经核实描绘该动作的帧。诚实描绘规则替代"不用其他文件"；同时写明前景遮挡层取自同一底图、程序化 VFX 与纸张道具不属于"模仿美术风格的替代图像"（README 明确允许用原坐姿、纸张与 CSS/VFX 表达） |
| b | 2.3 | 只定义了占满挂载位的占位；龙的醒来、抽卷、阅读序列缺失时，用整框占位替换已有的真实睡姿反而丢失信息 | 增加"动作占位徽标"：姿态有素材、长动作序列 runtime 导入并校验前，保留真实姿态并显示"动作素材待接入 / Motion asset pending: <slotId>" |
| c | 12.1、12.16 | 小肥鱼默认"舔草莓冰棍"没有任何素材 | 默认改为在壁炉左前方坐着打盹（补充交付的旧版透明坐姿 rest-girl-seated，2026-11-20 用户要求），带轻微呼吸与睡眠泡泡；预留 `fish.idle_popsicle` 挂载位，素材到位且需求确认后再接入 |
| d | 12.8 | 企鹅"睁眼"没有睁眼素材，rig 只有闭眼头部 | 醒来表现为移除 Zzz、头部抬起、显示气泡，全程闭眼；需求改为"移除 Zzz 并接过手稿" |
| e | 12.14 | 小肥龙醒来需抬头：wake 97 帧完整序列已制作并获准，runtime 导入待办 | runtime 导入并校验前保持真实睡姿（sleep-v3）并显示动作占位徽标；导入并校验通过、且单独的睡窝映射锚点校准后播放批准序列，使用该映射锚点，不套用睡姿坐标，也不套用 pull/read 的 (530,352)；不影响档案 |
| f | 6.4、12.19 | 需求写小z狐"抱着'休息中 zzz'木牌"，素材中没有木牌；需求也未规定默认位置 | 默认在右侧地毯边睡觉、不挡壁炉（README："正常状态下不挡炉"）；断线时同一素材移到炉膛前。木牌是叠加在角色上的双语 HTML 按钮，不绘制假木牌 |
| g | 12.9–12.12 | 需求未规定企鹅位置；素材清单指定企鹅在左窗边红椅上，由红椅遮挡 | 企鹅坐在红椅上完成全部审稿动作；"扔进壁炉"表现为纸张从红椅沿弧线飞入炉膛，"放入书架"表现为纸张飞向右侧书架 |
| h | Glossary Playable_State | 定义只要求"当前场景为主客厅且不在 Focus 静默"，没有提转场 | 额外要求 Scene_Manager 不在转场中，避免在转场过程中开始演出；转场最长 950 ms，不影响 1.10 与 9.10 的 1000 ms 时限 |
| i | 13.2–13.5 | license_source 为 `github_api` 或 `license_file` 但 license_spdx 为空的情形未覆盖 | 显示"授权状态未知"，依据字段照常按 13.2 显示；建议在 13.5 中补上这一情形 |
| j | 4.2、4.8 | 未说明可选字段值为 `null` 时如何处理 | 可选字段为 `null` 时按缺省处理；必填字段为 `null` 仍报错。与 5.12、14.8 的展示规则一致 |
| k | 15.1 | "以木筐卷轴与雕花宝箱的形式列出"：两张档案室底图是平面画，无法把任意数量的卷轴画进木筐 | 进入档案室时自动打开以木筐与宝箱分组样式呈现的 HTML 目录面板；场景中的左筐、右筐、宝箱热点分别作为"全部"、"Rejected"、"Accepted"筛选快捷方式 |
| l | 5.8、5.9 | 未规定页面加载时的 Connection_Mode | 默认 IDLE / No source（`connection.mode = null`），不持久化；加载时不发任何网络请求，快照预检只在用户选择 REPLAY 时进行；TEST 仅在开发构建中由开发者显式选择，不持久化；模式之间不自动回退或升级。对需求的影响：5.8 要求顶栏始终显示 LIVE/REPLAY/TEST 之一，需增加 IDLE · No source 显示状态；7.13 的"LIVE 下禁用"扩展到 IDLE；17.2、17.3、17.4 在刷新后须由用户显式重新选择 TEST 才会演出，17.3 的 3 秒时限从 Playable_State 下的释放开始计算 |
| m | 16.3、16.8 | 要求列出全部系统条目；"无法解析"条目每条最多保存 2000 字符原文，长期运行会占满 localStorage | 系统条目持久化最多保留最近 500 条；建议在 16.3 中写明上限 |

## 待确认问题

1. **小肥鱼 atlas 的 `support` 数组。** 每个 cell 带有 111 个小数（例如 140.5…152.9），含义未写明。设计不依赖它；如果它是接地线或脚底轮廓数据，请说明用途。
2. **小z狐的"正确 cell"。** 素材清单说 `sleep-v2.png`"需提取正确 cell"，但图中只有一个造型。本轮以 alpha 包围盒（x164–1556，y6–872）作为 cell，请确认是否另有图集信息。
3. **LIVE 后端契约。** 需要确认：心跳是否以具名事件（如 `event: heartbeat`）或 `data:` 消息发送（注释行 `: ping` 前端看不到，会被判为断线）；业务事件用未命名 `message` 还是以 EventType 命名；是否为前端来源配置了 CORS 响应头；是否支持 `Last-Event-ID` 续传；服务当前是否在线。
4. **小肥龙长动作素材状态**：wake 97 帧、pull 97 帧、read 141 帧完整 RGBA 序列已制作并获准，独立归档；轻量 starter 的 reference 仅有参考帧与 manifest，完整帧序列未包含其中。格式为 `frames/frame_%04d.png`（与 manifest 的 `frame_pattern` 一致）。标记为 runtime 导入/验证待办，而非未制作或待用户提供；导入验证前保留动作占位。
5. **小恶魔素材。** 目前全部状态为占位。是否有计划交付，交付时是单图还是图集。
6. **`research.started` 之后小肥鱼的去留。** 按 Requirement 12.16，队列为空时角色回到默认状态，小肥鱼会在演完"离开"后重新出现在壁炉前；企划书的语义是研究进行中她不在房间。是否需要增加"外出中"持续状态，直到收到该 run_id 的 `research.completed`、`research.failed` 或诚实结局事件？
7. **企鹅 rig 的头部偏移。** rig 未给出头部相对身体的位置。校准完成前，所有企鹅状态使用 #2 合成整图加整图 CSS 动作，大葱不单独挥动。这个降级是否可接受。
8. **真实历史快照。** 是否会提供 `public/replay/snapshot.json`。未提供或无效时应用不会进入 REPLAY：用户选择 REPLAY 后预检未找到有效快照，显示"暂无真实历史快照 / No real replay snapshot"，保持当前模式（启动时即 IDLE），不发送事件，也绝不改用测试数据。
9. **仓库公开与素材分发。** README 禁止公开发布起步包，美术授权未复核。若参赛提交要求公开仓库或公开演示站点，需要决定素材如何提供给评审（例如仓库只含代码与 spec、素材单独私下提供，或完成授权复核后再公开）。工作区目前不是 git 仓库，初始化时须先放入 `.gitignore` 再首次提交。
