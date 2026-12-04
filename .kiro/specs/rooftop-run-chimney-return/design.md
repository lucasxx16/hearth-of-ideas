# Design Document：小肥鱼的屋顶跑酷与烟囱返场

## Overview

三块拼起来：

1. **引擎里的 Excursion 状态**（`src/engine/excursion.ts` + `engine.ts` + Director_Queue 的放行钩子）。纯 TS、不碰 DOM，决定"她在不在屋里、什么时候开始回家、回家演出什么时候开始"。
2. **屋顶跑酷**（`src/rooftop/` 纯逻辑 + `src/components/rooftop/` 画布渲染）。物理、路线、自动跑、返程编排都在 Node 里可测；画布只负责画。
3. **主厅返场**（`src/components/scene/chimney-return.ts` 时间轴 + `MainView.tsx` 镜头）。按演出已播放毫秒数算出镜头角度、缩放、震屏和小肥鱼的姿态，确定性、可单测。

### 关键设计决策

| # | 决策 | 理由 | 放弃的备选 |
|---|---|---|---|
| R1 | Excursion 放在引擎里，屋顶画面只是它的视图 | 返程必须和 FIFO 队列、专注缓冲、刷新语义对齐；放在 UI 里无法在 Node 中验证"不卡队列、不重复演出" | 由 React 组件持有：测试要依赖 DOM，且刷新、切房时容易丢状态 |
| R2 | Director_Queue 增加 `gate` 钩子：队首是 Terminal_Event 且她在外面时先"扣住"不播 | 不改 FIFO，不跳过任何条目；返程演出仍是该事件自己的演出 | 把返程做成独立的伪事件：会污染档案与 Played_Ledger |
| R3 | 渲染层回调 + Return_Deadline 双保险 | 沿用 design D3"完成由引擎判定"：回调只能让返程提前，不能让队列无限等待；后台标签页 rAF 暂停也能前进 | 只等动画回调：渲染异常时队列永久挂起 |
| R4 | 屋顶物理与自动跑是同一套确定性步进函数 | 自动跑用"模拟候选动作 → 选第一个能落到下一块平台的"求解，执行时结果与模拟逐步一致；同一函数就是 Route_Validator，可直接校验以后 DeepSeek 排的路线 | 手写每段跳跃脚本：换路线就要重写，不能验证 |
| R5 | 小肥鱼屋顶形象用代码画的像素小人（418×235 画布 ×4 放大） | 多姿态（跑、跳、冲刺、眩晕、倒栽葱）要一致、可调；ComfyUI / Qwen Image 生成的序列帧难以保证逐帧同一角色与像素网格，本轮不用 | 生图后抠像切帧：一致性与透明边缘需要大量返工 |
| R6 | 主厅翻转：她在房间里转 +180°，镜头转 −180°，二者叠加后她在屏幕上基本保持直立 | "镜头跟着她转"的字面实现；房间被她带着翻回来。转轴取她身体中心并让它落在舞台中心 (836, 470)，首尾两端房间都铺满画面，中间露出夜空底 | 只转房间、她跟着一起转：屏幕上她会整圈翻滚，读不出"扶锅站直" |
| R7 | 返场时长固定 3600 ms，Calm_Variant 用同一时间轴 | 引擎不关心减弱动态效果；时长一致，队列行为一致 | 两种时长：减弱动态时演出队列节奏会变 |
| R8 | 已认可的旧烟囱入场保留给"没有 Excursion 的结束事件" | 待办记录明确保留旧出场；REPLAY 快照没有 `research.started`，照旧入场 | 所有结束事件都改用翻屏返场 |

## Architecture

```mermaid
stateDiagram-v2
  [*] --> Home
  Home --> Out: research.started 演出完成（只可能发生在 Playable_State）
  Out --> Out: research.progress / 其他 research.started（屋顶上冒气泡）
  Out --> Out: review.* / compliance.*（暂时切回主厅演完）
  Out --> Homing: 队首是 Terminal_Event（gate 扣住，设 Return_Deadline）
  Homing --> Home: 屋顶回调"钻进烟囱" 或 Deadline 到期 → 队首标 returnBefore 并立即开播
  Out --> Home: 用户切换 Connection_Mode（安静结束）
  Homing --> Home: 用户切换 Connection_Mode（安静结束，队首照常演出、走旧入场）
```

- `rooftopActive = excursion && scene=main && !transition && pomodoro≠focus && !(current 是 review.*/compliance.*)`，由引擎算好放进快照，UI 与引擎用同一个判断。
- 进入 homing 时如果 `rooftopActive` 为假（只可能是 Focus 且静默开关关闭），引擎下一拍直接结束 homing，主厅用 Calm_Variant。
- `fishAway = excursion !== null || 队列里有尚未开播的 returnBefore 条目`：主厅据此不画小肥鱼，避免回调与开播之间闪一帧。
- 引入 Excursion 后，缓冲开闸给第一条加的 `introBefore` 在她不在屋里时被忽略（返场本身就是入场）。

### 引擎接口增量

```ts
// engine/types.ts
type ExcursionReturnKind = 'normal' | 'interrupted';
interface QueueEntry { …; returnBefore?: ExcursionReturnKind }
interface ExcursionState {
  id: number; source: DataSource; runId?: string; startedAt: number;
  phase: 'out' | 'homing';
  homing?: { eventId: string; eventType: EventType; kind: ExcursionReturnKind; source: DataSource; since: number; deadlineAt: number };
}
// EngineSnapshot += excursion, rooftopActive, fishAway
// HearthEngineCommands += completeExcursionReturn(id)
// DirectorDeps += gate(entry), scriptOptions(entry), onCompleted(cur)
// DirectorQueue += markReturn(eventId, kind), startNow()
```

`scriptFor(record, { withReturn })`：先放 `fish.chimney_return`（3600 ms、无气泡），再接该事件原脚本；原脚本以入场开头的（completed / failed）把入场换成 `fish.back_manuscript` / `fish.back_empty_handed`，其余效果整体后移。

## 屋顶跑酷

### 物理（`src/rooftop/physics.ts`，y 向下，单位为画布像素）

| 参数 | 值 | 说明 |
|---|---|---|
| 固定步长 | 1/120 s | 渲染层用累加器 |
| 奔跑 | 128 px/s；地面加速 1100、减速 1400；空中 700 / 420 | |
| 起跳 | 300 px/s；上升重力 780，顶点（\|vy\|<45 且按住）×0.6；下落重力 1000 | 满跳高 ≈ 60 px（约两个身高） |
| 跳跃截断 | 松开且上升速度 >110 时 vy × 0.5 | 小跳 |
| 土狼 / 缓冲 | 0.09 s / 0.13 s | |
| 冲刺 | 0.15 s × 320 px/s，期间 vy=0；结束后 140 px/s；每次离地一次 | "跳跃接冲刺"可多跨约 30 px |
| 下落上限 | 430；按↓ 1600 / 540 | |

参考：Poteto《Rooftop Reset》的手感（土狼时间、缓冲、截断跳、冲刺期间无重力、单向平台）。数值按本项目画布与角色尺寸重新调过，没有复用其代码或素材。

### 路线（`src/rooftop/route.ts`）

- 平台 `{ x, y, w, kind }`，`y` 为顶面；`kind ∈ home_chimney | home_ridge | ridge | chimney | plank | tower`。
- 固定一圈：屋脊热身 → 两级烟囱往上爬 → 高屋脊 → 木板长跳 → 下一级 → 跳跃接冲刺的大缺口 → 两级烟囱 → 塔顶（最高点）→ 四级下坡 → 回到起始高度。首尾同高，按圈宽平移无限重复。
- 回家路线：落地平台之后的平台全部撤掉，接上 `木板 → 木板 → 自家屋脊 → 自家烟囱`（相对落地平台的固定偏移）。中断返程则把自家房子放在她正下方约 260 px 处。
- 数据结构即"预制部件 + 排列"，DeepSeek 下一步只需输出同样的数组，再交给 `validateRoute`。

### 自动跑（`src/rooftop/autopilot.ts`）

落地时（以及接手交还、复位后）为"到下一块平台"求一个计划：起跳位置 × 按住时长 × 冲刺时机 × 空中刹车时机，按"越简单越优先"排序，逐个用同一物理函数模拟，第一个稳稳落到目标平台（离两端各 ≥2 px）的被采用。执行时按步回放输入，结果与模拟一致。都不行时退化为"跑到边缘满跳 + 顶点冲刺"。

### 返程编排（`src/rooftop/session.ts`）

- 正常：`wait_land`（≤2.5 s，超时交给自动跑）→ `splice`（新平台依次升起、旧平台下沉，约 0.6 s）→ `run_home`（自动跑，玩家不能操作）→ `dive`（跳上烟囱口、翻成头朝下、钻进去、冒灰）→ `iris`（黑圈收拢 0.3 s）→ 回调。
- 中断：`wait_land` → 🗿 出现（0.25 s）+ 台词（1.5 s）→ 停半拍（0.45 s）→ 砸下（0.12 s，震屏、"咚"）→ 眩晕、脚下平台碎裂（0.35 s）→ 下坠（镜头跟随，水平吸向烟囱口）→ 钻进烟囱 → `iris` → 回调。

## 主厅返场时间轴（`chimney-return.ts`，Flip 版本）

| 时刻 (ms) | 镜头 θ / 缩放 | 小肥鱼（房间坐标，身体中心 C） | 其他 |
|---|---|---|---|
| 0–260 | 180° / 1.04 | 在烟囱里 | 黑幕淡出，炉口喷灰 |
| 140–520 | 同上 | 从炉膛 (925,300) 加速冲到 C=(836,470)，头朝下（ψ=180°），fall-roll #1 | 先在炉框遮挡层后，出炉后在前 |
| 520 | 同上，镜头往里顶 0.035 再弹回 | 铁锅先着地，fall-roll #0，以锅顶为基准沿身体轴压扁 0.82 | 震屏 12 px 衰减 360 ms、双圈闪光、尘土、"铛！" |
| 520–1150 | 同上 | 插在地上晃（ψ 衰减摆动）；760 起 tap-peace #3 扶锅 | 中断返程头顶一直转星星 |
| 1150–1330 | 180→188°（反向预备） | fall-roll #11 蹲住发力 | |
| 1330–2330 | 188→−6°，缩放峰值 1.26 | ψ 180→360（领先镜头 70 ms），#11 → #12 → #13；屏幕上倾斜始终 <25° | 夜空底、屏幕空间速度线 |
| 2330–2600 | −6→0°（回弹） | 双脚落地，轻压扁 | 脚下尘土 |
| 2600–3000 | 0° | 结尾：带稿比耶（tap-peace #7）/ 空手耸肩（#0）/ 中断揉锅（#3） | |
| 3000–3400 | 0° | 弧线跳回待机位 (700,660)，落在下一步要用的那一帧 | |
| 3400–3600 | 0° | 停稳 | 接事件原演出 |

Calm_Variant：同一时刻表；房间始终正立，0–520 只有黑幕淡出与炉口灰；520 起头朝下的扶锅姿态淡入（静止），1400 交叉淡化为站姿，3000 淡出待机位再淡入，无旋转、无缩放、无震屏。

## Testing Strategy

- `tests/unit/excursion.test.ts`：出发只在演出 started 后；Focus 不切屋顶；homing 扣住队首；回调 / Deadline 后开播且带返场前缀；切换来源安静结束；`system.disconnected` 与 LIVE 断线不影响；`research.empty` 空手；中断映射。
- `tests/properties/excursion.property.test.ts`：混入 started / 结束事件 / 切房 / 番茄钟 / 刷新的随机操作下，FIFO 与至多一次仍成立。
- `tests/unit/rooftop-route.test.ts`：固定路线每段可跳通；从每块平台接回家路线都能跳通；中断下坠落进烟囱；模拟确定性。
- `tests/unit/chimney-return.test.ts`：Flip 首尾房间正、反；铁锅着地早于站起；结尾停在待机位；Calm 全程不旋转不缩放不震屏。
- 浏览器检查：`scripts/smoke-rooftop.mjs [normal|interrupted|empty|calm|play|dock|prod]` 用本机 Edge 截取出发、屋顶、返程关键帧到 `.verify/`；返场逐帧用开发模式的 `window.__hearthReturnScrub` 定格，截图耗时不影响取帧。`scripts/contact-sheet.ps1` 把一组截图拼成接触印样，人工核对节奏。

## 已知取舍

- 真实 REPLAY 快照只有一条 `research.completed`，没有 `research.started`，所以 REPLAY 下她不出门，结束事件走原有烟囱入场；不为演示屋顶补造历史开始事件。屋顶与两种返程用 TEST 场景演示。
- 屋顶上的小肥鱼与 🗿 都是代码画的像素小人，没有使用 ComfyUI / Qwen Image 生图；主厅返场用的是已认可的 fall-roll 与 tap-peace 图集帧。
- 研究进度（`research.progress`）在屋顶上只冒蒸汽和气泡；`review.*`、`compliance.*` 在她出门时到队首，会暂时切回主厅演完再回屋顶（实际流水线里少见）。
