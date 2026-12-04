# Implementation Plan：思想壁炉 Web 原型（hearth-of-ideas-web-prototype）

## Overview

按 `design.md` 实现第一版 Web 原型。顺序是先做不依赖 DOM 的引擎与纵向切片测试，让 Requirement 17 那一幕最早可验证，再接素材层、双语、场景与 HUD。

实现约束（来自 design.md，requirements.md 尚未同步的地方以 design.md 为准）：

- 启动默认 IDLE / No source（`connection.mode = null`，不持久化）；加载时不发任何网络请求；REPLAY 只在用户选择时做同源快照预检；TEST 只在开发构建中由用户显式选择，不持久化；任何失败都不自动回退或升级模式。IDLE 恢复流程跳过 `director.evaluate()`；Dock 在 IDLE 与 LIVE 下禁用"▶ 回放事件"。
- 素材：`npm run assets:sync` 只复制 `handoff-assets/asset-manifest.json` 中 `assets/` 开头且 sha256 校验通过的文件；`reference/` 永不复制、永不被产品绑定引用。缺失素材显示姿态占位；小肥龙 wake/pull/read 完整序列已获准但本轮未导入，runtime 导入并校验前保持真实睡姿并显示动作占位徽标；wake 使用单独的睡窝映射锚点（未校准，不套用睡姿坐标）。不生成、不替换美术。所有坐标为"待校准"近似值。
- 不 `git init`；按设计写入 `.gitignore`。

## Tasks

- [x] 1. 工程骨架与测试替身
  - [x] 1.1 创建 Vite + React 18 + TypeScript（strict）+ TailwindCSS + `motion` 工程
    - `package.json` 脚本：`dev`、`build`（先 `tsc --noEmit` 再 `vite build`）、`test`（`vitest --run`）、`typecheck`、`assets:sync`
    - `tsconfig.json`、`vite.config.ts`（含仅 `serve` 生效的 `/__calibration__/` 参考帧映射插件）、`vitest` 配置、`index.html`、`src/index.css`
    - 按设计写入 `.gitignore`（`handoff-assets/`、`*.zip`、`public/assets/**`、`public/replay/snapshot.json` 等）
    - _Requirements: 17.6；design D1、D9_
  - [x] 1.2 测试基础设施
    - `tests/setup.ts`：`fc.configureGlobal({ numRuns: 100 })`
    - `tests/fakes/`：`FakeClock` + `FakeScheduler`、带写入日志与失败注入的 `MemoryStorage`、`FakeEventSource`、`fakeFetchText`
    - _Requirements: 17.6_

- [x] 2. 引擎核心类型、契约与持久化
  - [x] 2.1 `engine/types.ts`、`engine/ports.ts`
    - 16 种 EventType、7 种 verdict、4 种 license_source、Data_Source、ConnectionMode（可为 null）、ArchiveRecord、队列与缓冲条目、SystemEntry、StatusNotice
    - _Requirements: 4.1、4.3、4.4、5.4_
  - [x] 2.2 `engine/contract/`：`iso-time.ts`、`parser.ts`、`printer.ts`
    - 严格校验带时区 ISO 8601；契约外字段丢弃；可选字段 null 视为缺省；只要有一个字段非法就整体报错并给出字段路径
    - _Requirements: 4.1–4.10_
  - [ ]* 2.3 属性测试：合法输入解析保真
    - **Property 2: 合法输入解析保真**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.9, 4.10**
  - [x] 2.4 属性测试：解析与序列化往返
    - **Property 1: 解析与序列化往返**
    - **Validates: Requirements 4.6, 4.7**
  - [ ]* 2.5 属性测试：非法输入被拒且无副作用
    - **Property 3: 非法输入被拒且无副作用**
    - **Validates: Requirements 4.5, 4.8**
  - [x] 2.6 `engine/persistence/`：版本化键、`{ schema: 1, data }` 包装、探测与 MemoryStorage 回退、写入失败返回 false
    - _Requirements: 8.4、8.8、8.9、9.6、11.4、11.12_

- [x] 3. 档案、缓冲、队列、番茄钟、场景
  - [x] 3.1 `engine/archive/`：只追加、冻结记录的 Archive_Store；`listScrolls`、`filterScrolls`、`historyOf`、`scrollMark`、`shelfScrolls`、`deskScroll`
    - _Requirements: 8.1、8.2、8.5、8.7、14.4、14.11、15.1–15.7_
  - [x] 3.2 属性测试：档案筛选完整性
    - **Property 21: 档案筛选完整性**
    - **Validates: Requirements 15.3, 15.4, 15.5**
  - [ ]* 3.3 属性测试：卷轴列表、卷轴标记、书架与书桌绑定
    - **Property 20、22、23**（本轮只写了 Property 22，见 `tests/properties/archive.property.test.ts`；20、23 未写）
    - **Validates: Requirements 14.4, 14.11, 15.1, 15.6, 15.7**
  - [x] 3.4 `engine/pending-batch.ts`：按 seq 释放、去重、首条 `introBefore`
    - _Requirements: 11.1、11.4–11.6、11.9、11.10_
  - [x] 3.5 `engine/director/`：Director_Queue、Played_Ledger、`isPlayable`（IDLE 恒为 false）、`effectiveMinDuration`
    - 队首播放期间不出队；完成时先写 Played_Ledger、再出队并持久化；队列非空且可播时直接衔接下一条
    - _Requirements: 1.9、1.10、9.1–9.11_
  - [x] 3.6 `engine/pomodoro.ts`：`restorePomodoro`、`selectMode`、`tick`、`remainingSeconds`、`formatMmSs`
    - _Requirements: 10.1–10.11_
  - [ ]* 3.7 属性测试：番茄钟显示、转换与恢复
    - **Property 11、12、13**
    - **Validates: Requirements 10.2–10.7, 10.9, 10.11**
  - [x] 3.8 `engine/scene-manager.ts`：800 ms 转场锁、同场景请求忽略
    - _Requirements: 1.1、1.3–1.6_

- [x] 4. 角色状态机、日志、来源视图与测试数据
  - [x] 4.1 `engine/characters/`：状态 ID、演出脚本 `scriptFor`、`DEFAULT_BOARD`、`applyScript`、`poseAt`、`foxPose`（接受 null）、`dragonPose`
    - 按"演出编排"表实现 16 种事件；只有 `review.rejected` 的 `burn` 为 true；批次开场入场约 1333 ms
    - _Requirements: 11.9、12.1–12.19、13.8、13.9_
  - [x] 4.2 属性测试：诚实状态区分
    - **Property 15: 诚实状态区分**
    - **Validates: Requirements 12.5, 12.6, 12.7, 12.12, 12.13, 12.15, 13.8**
  - [ ]* 4.3 属性测试：演出衔接、小z狐只由连接状态决定
    - **Property 17、18**
    - **Validates: Requirements 6.4, 12.16, 12.19, 13.9**
  - [x] 4.4 `engine/event-log.ts`、`engine/status-notice.ts`
    - _Requirements: 7.12、8.6、16.3、16.8_
  - [x] 4.5 `engine/provenance/`：`displayField`、`classifySourceUrl`、`licenseBadge`、`toProvenanceView`
    - _Requirements: 5.5、5.11、5.12、13.1–13.6、14.3–14.8、14.10_
  - [x] 4.6 属性测试：授权徽章决策
    - **Property 25: 授权徽章决策**
    - **Validates: Requirements 13.2, 13.3, 13.4, 13.5, 14.8**
  - [x] 4.7 属性测试：来源链接安全分类
    - **Property 26: 来源链接安全分类**
    - **Validates: Requirements 14.5, 14.6**
  - [ ]* 4.8 属性测试：字段显示不编造
    - **Property 24: 字段显示不编造**
    - **Validates: Requirements 3.7, 5.11, 5.12, 13.1, 13.6, 14.3, 14.8**
  - [x] 4.9 `engine/test-data/`：9 条测试流（共 30 条事件）与两个 Test_Scenario（`all_samples`、`focus_rejection`）
    - _Requirements: 5.6、7.1–7.4_
  - [x] 4.10 单元测试：测试数据集一致性
    - 每条事件可解析；四种结局与六种诚实类型齐全；title 或 summary 含"测试样例 / Test sample"；source_url 只用示例域名或空字符串
    - _Requirements: 5.6、7.1–7.4_

- [x] 5. 适配器与组合根
  - [x] 5.1 `engine/adapters/`：数据集发射器（1000 ms 间隔）、Test_Adapter、Replay_Adapter（选择时预检、按时刻稳定排序、空 source_url 降级为 TEST）、Live_Adapter（具名心跳、30 秒静默与打开超时、5/10/20/40/60 秒退避、每次断线只发一条 `system.disconnected`）
    - _Requirements: 5.1–5.5、5.10、6.1–6.3、6.7–6.11、7.6–7.11_
  - [ ]* 5.2 属性测试：断线事件与退避序列、回放顺序与摘要计数
    - **Property 19、27**
    - **Validates: Requirements 6.2, 6.3, 6.8, 6.9, 7.7, 7.9, 7.11**
  - [x] 5.3 `engine/ingest.ts` 与 `engine/engine.ts`（`createHearthEngine`）
    - 先存档后路由；启动恢复顺序按设计执行，最后设为 IDLE 并跳过 `director.evaluate()`；`setConnectionMode` 支持 null；REPLAY 预检失败不切换；TEST 仅在 `allowTest` 时可选；回放摘要在 Focus 静默时只写日志
    - _Requirements: 5.4、5.8–5.10、7.12–7.14、8.1–8.9、9.1–9.11、10.5–10.9、11.1–11.12、17.1–17.9_
  - [x] 5.4 属性测试：接收幂等
    - **Property 5: 接收幂等**
    - **Validates: Requirements 6.11, 7.14, 8.2, 8.3, 17.8**
  - [x] 5.5 属性测试：FIFO 与至多一次（跨刷新）
    - **Property 8: FIFO 与至多一次（跨刷新）**
    - **Validates: Requirements 1.9, 9.1, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10**
  - [x] 5.6 属性测试：焚烧仅限拒稿且不改档案
    - **Property 16: 焚烧仅限拒稿且不改档案**
    - **Validates: Requirements 8.5, 8.7, 12.9, 12.10, 12.11, 12.15**
  - [ ]* 5.7 属性测试：Data_Source 只由适配器决定、先存档后路由、存档往返、缓冲释放
    - **Property 4、6、7、10**
    - **Validates: Requirements 5.1–5.5, 8.1, 8.4, 8.9, 9.9, 11.1, 11.2, 11.4–11.10**

- [x] 6. 纵向切片集成测试（Requirement 17）
  - [x] 6.1 `tests/integration/vertical-slice.test.ts`
    - 按 design.md "纵向切片集成测试"的 10 个步骤执行；每次刷新后先断言 IDLE、无网络请求、无演出，再显式重新选择 TEST
    - _Requirements: 17.1–17.9_

- [x] 7. Checkpoint：运行 `npm test`，确保全部测试通过；有问题先解决再继续

- [x] 8. 素材层与同步脚本
  - [x] 8.1 `src/assets/`：`asset-sources.ts`、`state-bindings.ts`（每个角色状态与场景图层恰好一个挂载位）、`layout.ts`（待校准坐标、遮挡多边形、热点）、`manifest-validate.ts`、`loader.ts`（10 秒超时、尺寸校验、描述文件解析、帧序列全帧就绪才算可用）、`resolve.ts`
    - _Requirements: 1.8、2.1–2.9、12.18_
  - [x] 8.2 属性测试：素材绑定诚实性
    - **Property 32: 素材绑定诚实性**
    - **Validates: Requirements 1.8, 2.2, 2.3, 2.4, 2.5**
  - [x]* 8.3 属性测试：素材清单校验
    - **Property 31: 素材清单校验**
    - **Validates: Requirements 2.8**
  - [x] 8.4 `scripts/assets-sync.mjs`：按 sha256 与字节数校验后复制到 `public/assets/`，跳过 `reference/`，已存在且一致的文件不覆盖，任何失败以非零退出码结束；执行一次同步
    - _Requirements: 2.1、2.9；design D9_

- [x] 9. 双语与 React 绑定
  - [x] 9.1 `src/i18n/`：zh-CN 与 en 字典（键集合相同）、带回退与一次性警告的翻译函数、`resolveInitialLanguage`、`I18nProvider`
    - _Requirements: 3.1–3.9_
  - [ ]* 9.2 属性测试：初始语言决定、文案缺失回退
    - **Property 29、30**
    - **Validates: Requirements 3.6, 3.8, 3.9**
  - [x] 9.3 `src/react/`：`EngineProvider`、`useEngine`（`useSyncExternalStore`）、`useEngineCommands`、`useNow`
    - _Requirements: 3.4_

- [x] 10. 场景组件
  - [x] 10.1 `Stage`（1672×941 房间坐标、contain 缩放）、`SceneRoot`（800 ms 镜头推拉转场、转场期间屏蔽点击、减少动态效果时改为交叉淡化）
    - _Requirements: 1.1、1.3–1.6_
  - [x] 10.2 `MainHearthRoom`：底图、同底图裁切的遮挡层、炉火光、暖光、余烬、雨窗、Chimney_Spark、五个角色挂载位与热点（档案入口、书桌手稿、书架丝带、小恶魔、小z狐木牌）
    - _Requirements: 1.7、6.4、11.2、12.1、14.1、14.9、14.11_
  - [x] 10.3 `ArchiveRoom`：两张底图互斥渲染、天窗星光、吊灯光、小肥龙睡姿与动作占位徽标、返回走廊、左右卷轴筐与宝箱热点
    - _Requirements: 1.4、12.14、15.1_
  - [x] 10.4 角色渲染：`CharacterSprite`（图集 cell 播放 + CSS 动作）、`PosePlaceholder`、`MotionPlaceholderBadge`、`Bubble`（含 Data_Source 标签）、`ZzzMarker`、`PaperProp`、演出时间轴
    - _Requirements: 2.2–2.7、5.7、12.2–12.18_
  - [x] 10.5 演出特效：`BurnEffect`（Canvas 火花，只在渲染层）、蒸汽、修订印章、状态图标、庆祝星点
    - _Requirements: 8.7、12.3、12.5–12.13_
  - [x] 10.6 `CalibrationOverlay`：仅开发模式且 `?calibrate=1` 时显示热点、锚点、遮挡多边形与指针坐标
    - _Requirements: design 手动校准_

- [x] 11. HUD 组件与应用组装
  - [x] 11.1 `TopBar`（IDLE · No source 初始显示、来源选择、TEST 仅开发构建、语言切换、Status_Notice）、`DataSourceTag`、`LicenseBadge`
    - _Requirements: 3.2、5.7–5.10_
  - [x] 11.2 `PomodoroHUD`、`Dock`（IDLE 与 LIVE 下禁用回放、回放中禁用、TEST 场景选择）
    - _Requirements: 7.5、7.10、7.13、10.1、10.2、10.8–10.10、11.12、16.1、16.5、16.6_
  - [x] 11.3 `EventLogPanel`、`ProvenanceDrawer`（12 个字段、徽章、事件历史、降级说明、安全链接、Esc 关闭、焦点管理）
    - _Requirements: 13.1–13.6、14.1–14.10、16.2–16.4、16.7、16.8_
  - [x] 11.4 `ArchiveCatalog`、`ConnectionPanel`、`ImpInfoPanel`
    - _Requirements: 6.5–6.7、6.9、6.10、13.7、15.1–15.10_
  - [x] 11.5 `App.tsx` 与 `main.tsx`：首屏前确定语言、注入浏览器端口、`allowTest = import.meta.env.DEV`
    - _Requirements: 1.2、3.5、3.6_
  - [ ]* 11.6 组件测试：无文本输入框、抽屉链接安全、档案目录与抽屉冒烟
    - _Requirements: 1.2、14.5、14.6、17.5_

- [x] 12. 最终检查
  - 运行 `npm test`、`npm run build`；启动开发服务器，在浏览器中手动走一遍 Requirement 17 那一幕并截图核对；记录仍需校准的坐标与未接入的素材
  - _Requirements: 17.1–17.9_

- [x] 13. 追加（2026-11-20）：小肥鱼打盹待机与树根短廊转场
  - [x] 13.1 补充素材同步：`scripts/assets-supplement.json` 登记 `rest-girl-seated.png`（字节数与 sha256），`assets-sync.mjs` 按同样规则校验并复制到 `public/assets/characters/small-fish/rest/`
    - _design：素材隐私与同步管线第 6 步_
  - [x] 13.2 `src.fish.rest_seated` 与 `slot.fish.idle` 改绑坐姿整图：坐姿锚点与缩放（按锅沿宽度对齐站姿头身比例，待校准）、`m-doze` 轻微呼吸、鼻尖睡眠泡泡（随呼吸鼓起缩小、每三次呼吸破一次）、出现时淡入；减少动态效果时静止
    - _Requirements: 2.2、12.1；design 第 c 项_
  - [x] 13.3 树根短廊转场：转场对象带 `durationMs`（默认 950 ms），`SceneRoot` 按视口矩形关键帧推进主客厅 → 压暗 → 走廊深处 → 廊口 → 睡窝近景 → 整屋，落点浮尘；返回反向；转场中隐藏文字热点；开发模式 `?transitionMs=` 试看
    - _Requirements: 1.3–1.5_
  - [x] 13.4 验证：`npm test`、`npm run build`，浏览器截图核对打盹姿态与转场中间帧
