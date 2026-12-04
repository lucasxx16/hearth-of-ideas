# Implementation Plan：小肥鱼的屋顶跑酷与烟囱返场

基线：哈基米总装版副本（12 个测试文件 / 34 项通过，typecheck 通过）。完成后：17 个测试文件 / 63 项通过，typecheck、生产构建通过。

- [x] 1. 引擎：Excursion 状态与队列放行
  - [x] 1.1 `engine/excursion.ts`：结束事件 → 返程类型映射（completed / empty / unknown → 正常；failed / blocked → 中断）、只能在屋里看的事件类型、Deadline 常量（正常 16 s、中断 10 s）
  - [x] 1.2 Director_Queue：`gate` / `scriptOptions` / `onCompleted` 钩子，`markReturn`、`startNow`、`resetFish`；队列持久化带 `returnBefore`
  - [x] 1.3 `engine.ts`：Excursion 生命周期、`rooftopActive`、`fishAway`、`completeExcursionReturn`、切换来源安静结束
  - [x] 1.4 `scripts.ts` / `states.ts`：`fish.chimney_return`（3600 ms）、`fish.back_manuscript`、`fish.back_empty_handed`；`withReturn` 替换原入场、忽略批次开场
  - [x] 1.5 TEST 屋顶场景（屋顶·带回成果 / 空手回来 / 研究中断），TestAdapter 支持逐条间隔，每次播放新 event_id
  - [x] 1.6 `tests/unit/excursion.test.ts`（14 项）与 `tests/properties/excursion.property.test.ts`（FIFO / 至多一次在出门、返程、切房、番茄钟、切来源、刷新混合下仍成立）
- [x] 2. 屋顶纯逻辑（`src/rooftop/`）
  - [x] 2.1 `physics.ts`：1/120 s 步长、土狼 0.09 s、缓冲 0.13 s、截断跳、顶点减重、冲刺 0.15 s、快落、单向平台
  - [x] 2.2 `route.ts`：15 块一圈的固定路线（首尾同高、无限循环）、回家路线拼接、中断时把自家房子放在正下方
  - [x] 2.3 `autopilot.ts`：模拟求解（严格落点优先、停稳原地起跳）、`traverse` 即 Route_Validator
  - [x] 2.4 `session.ts`：控制权交接（4 秒不按键交还）、失手复位、正常 / 中断返程编排、特效事件
  - [x] 2.5 `tests/unit/rooftop-route.test.ts`、`tests/unit/rooftop-session.test.ts`
- [x] 3. 屋顶渲染（`src/components/rooftop/`）
  - [x] 3.1 像素小肥鱼（代码绘制，自动描边 + 浅色光边）与 🗿
  - [x] 3.2 夜空、月亮、三层远景小镇、屋脊 / 烟囱 / 木板 / 塔楼、自家小屋、雨、暗角
  - [x] 3.3 `RooftopRun.tsx`：固定步长循环、键盘、HUD、气泡、Data_Source 标签、LIVE 断线提示、减弱动态效果
- [x] 4. 主厅返场
  - [x] 4.1 `chimney-return.ts` 时间轴（Flip / Calm）与 `tests/unit/chimney-return.test.ts`
  - [x] 4.2 `MainView.tsx`：镜头容器、夜空底、震屏、屏幕空间"铛！"与速度线、黑幕、屋顶切入
  - [x] 4.3 `ChimneyReturn.tsx`：图集帧、旋转、以锅顶 / 脚底为基准的压扁、尘土、炉口喷灰、星星
- [x] 5. 文案（中英键集一致）、状态绑定（每个状态恰好一个挂载位）、样式
- [x] 6. 回归：typecheck、build、vitest；`scripts/smoke-rooftop.mjs` 在开发与生产预览下截图核对出发 / 屋顶 / 接手 / 两种返程 / 减弱动态 / Dock 完整流程，无控制台错误、无失败请求

## 下一步（未做）

- [ ] DeepSeek 选部件排路线：每关开始前请求 `RouteStep[]`，用 `traverse` 本地校验；校验不通过或超时回退 `LOOP`。API 密钥放环境变量或本地配置，不进前端包。
- [ ] 更多预制背景、跳台与障碍；关卡数量。
- [ ] 用户在 Windows 上实际手感验收；必要时调 `PHYS` 与镜头参数。
