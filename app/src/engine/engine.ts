import { chooseRooftopTheme, type SceneryPlatform } from '../rooftop/scenery';
import { ArchiveStore } from './archive/archive-store';
import { recordFromJson, recordToJson, type ArchiveRecordJson } from './archive/record-json';
import { LiveAdapter } from './adapters/live-adapter';
import { ReplayAdapter, precheckReplaySnapshot, type ReplaySnapshot } from './adapters/replay-adapter';
import type { AdapterSink, DatasetCounts } from './adapters/sink';
import { TestAdapter } from './adapters/test-adapter';
import { foxPose } from './characters/fox';
import type { CharacterBoard } from './characters/scripts';
import type { FoxState } from './characters/states';
import { parseAgentEvent } from './contract/parser';
import { toCanonicalJson } from './contract/printer';
import { DirectorQueue, type CurrentPerformance } from './director/director-queue';
import { isPlayable } from './director/playable';
import { RETURN_DEADLINE_MS, isHallOnly, returnKindFor } from './excursion';
import { systemEntryFromJson, trimSyslog } from './event-log';
import { EMPTY_DAYBOOK, isFocusResult, localDay, readDaybook, type FocusDaybook } from './focus-daybook';
import { localTrainingEvent } from './pytorch-report';
import { PendingBatch } from './pending-batch';
import { createPersistence } from './persistence/persistence';
import { pomodoroToJson, restorePomodoro, selectMode, tick } from './pomodoro';
import { DEFAULT_CONFIG, type EngineConfig, type EngineDeps, type TimerHandle } from './ports';
import { INITIAL_SCENE, completeTransition, requestScene as requestSceneState } from './scene-manager';
import type {
  AgentEvent,
  ArchiveRecord,
  ConnectionMode,
  DataSource,
  DowngradeReason,
  ExcursionReturnKind,
  ExcursionState,
  IngestOutcome,
  LiveState,
  PendingEntry,
  PersistTarget,
  PomodoroMode,
  PomodoroState,
  QueueEntry,
  SceneId,
  SceneState,
  StatusNotice,
  StatusNoticeKind,
  SystemEntry,
  TestScenarioId,
} from './types';

export interface EngineSnapshot {
  scene: SceneState;
  connection: {
    mode: ConnectionMode | null;
    live: LiveState;
    /** 启动时为 false（未检查），仅在用户发起的预检成功后为 true */
    replayAvailable: boolean;
    /** 用户选择 REPLAY 后、预检完成前为 true */
    replayChecking: boolean;
    allowTest: boolean;
  };
  pomodoro: PomodoroState;
  focusQuiet: boolean;
  focusDaybook: FocusDaybook;
  archive: readonly ArchiveRecord[];
  pending: readonly PendingEntry[];
  queue: readonly QueueEntry[];
  played: ReadonlySet<string>;
  current: CurrentPerformance | null;
  board: CharacterBoard;
  fox: FoxState;
  /** pending.length > 0 */
  chimneySpark: boolean;
  systemLog: readonly SystemEntry[];
  replay: { running: boolean; scenario: TestScenarioId };
  notice: StatusNotice | null;
  persistence: { available: boolean; archiveDirty: boolean };
  /** 小肥鱼出门中（rooftop-run-chimney-return）；null 表示她在屋里 */
  excursion: ExcursionState | null;
  /** 此刻应当显示屋顶画面（Excursion 存在、主客厅、非转场、非 Focus、当前演出不是只能在屋里看的） */
  rooftopActive: boolean;
  /** 主厅不绘制小肥鱼：她在外面，或已钻进烟囱、返场演出尚未开始 */
  fishAway: boolean;
}

export interface HearthEngineCommands {
  /** null = IDLE · No source：不创建适配器、不发网络请求、不播放队列 */
  setConnectionMode(mode: ConnectionMode | null): void;
  setTestScenario(id: TestScenarioId): void;
  playDataset(testPlatforms?: readonly SceneryPlatform[]): void;
  reconnectLive(): void;
  refreshSharedArchive(): void;
  setPomodoroMode(mode: PomodoroMode): void;
  setFocusQuiet(on: boolean): void;
  ingestPyTorchReport(report:unknown):void;
  requestScene(to: SceneId): void;
  setDesktopExterior(on:boolean):void;
  /** 屋顶画面报告"她已钻进烟囱"：结束 homing 并立即开始返场演出；id 不符或不在 homing 时忽略 */
  completeExcursionReturn(excursionId: number): void;
}

export interface HearthEngine extends HearthEngineCommands {
  getSnapshot(): EngineSnapshot;
  subscribe(listener: () => void): () => void;
  now(): number;
  /** 取消全部计时器、关闭 EventSource（测试中用于模拟刷新） */
  dispose(): void;
  /** 供测试与适配器使用的接收入口 */
  readonly sink: AdapterSink;
}

interface QueueEntryJson {
  eventId: string;
  introBefore: boolean;
  deliveredTogether?: readonly string[];
  returnBefore?: ExcursionReturnKind;
  record: ArchiveRecordJson;
}
interface PendingEntryJson {
  eventId: string;
  record: ArchiveRecordJson;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type SystemEntryInput = DistributiveOmit<SystemEntry, 'seq' | 'receivedAt'>;

export function createHearthEngine(deps: EngineDeps): HearthEngine {
  const config: EngineConfig = { ...DEFAULT_CONFIG, ...deps.config };
  const { clock, scheduler } = deps;
  const persistence = createPersistence(deps.storage);

  const archive = new ArchiveStore();
  const pending = new PendingBatch();
  let syslog: SystemEntry[] = [];
  let seqCounter = 0;
  let pomodoro: PomodoroState = { mode: 'idle' };
  let focusQuiet = true;
  let desktopExterior = false;
  let focusDaybook = EMPTY_DAYBOOK;
  let scene: SceneState = INITIAL_SCENE;
  let mode: ConnectionMode | null = null;
  let replayAvailable = false;
  let replayChecking = false;
  let precheckToken = 0;
  let replaySnapshot: ReplaySnapshot | null = null;
  let scenario: TestScenarioId = 'all_samples';
  let notice: StatusNotice | null = null;
  let archiveDirty = false;
  const failing: Record<PersistTarget, boolean> = { archive: false, pending: false, queue: false, played: false };
  let disposed = false;
  let tickTimer: TimerHandle | null = null;
  let transitionTimer: TimerHandle | null = null;
  // 小肥鱼出门（不持久化：刷新后她在屋里，Requirement 7.6）
  let excursion: ExcursionState | null = null;
  let excursionSeq = 0;
  let returnTimer: TimerHandle | null = null;

  const listeners = new Set<() => void>();
  let cached: EngineSnapshot | null = null;

  function emit(): void {
    if (disposed) return;
    cached = null;
    for (const l of [...listeners]) l();
  }

  function setNotice(kind: StatusNoticeKind, params?: Record<string, number | string>): void {
    notice = params ? { kind, at: clock.now(), params } : { kind, at: clock.now() };
  }

  function nextSeq(): number {
    const s = seqCounter;
    seqCounter += 1;
    return s;
  }

  function addSystem(input: SystemEntryInput): void {
    const entry = { ...input, seq: nextSeq(), receivedAt: clock.now() } as SystemEntry;
    syslog = trimSyslog([...syslog, entry]);
    persistence.save('syslog', syslog);
    emit();
  }

  function markPersistFailed(target: PersistTarget): void {
    if (failing[target]) return;
    failing[target] = true;
    addSystem({ kind: 'persist_failed', target });
  }

  const canPlay = (entry?:QueueEntry) =>
    !desktopExterior&&(entry?.deliveryKind!=='pytorch'||!excursion)&&isPlayable({scene,pomodoroMode:pomodoro.mode,focusQuiet,
      connectionMode:entry&&(entry.record.origin==='pytorch'||entry.deliveryKind==='mixed')?'LIVE':mode});

  // ---------------------------------------------------------------- 出门与返程
  /** 屋顶画面此刻是否可见（与渲染层同一个判断）。 */
  function rooftopActiveNow(): boolean {
    if (!excursion) return false;
    if (scene.scene !== 'main' || scene.transition !== null) return false;
    if (pomodoro.mode === 'focus') return false;
    const cur = director.current;
    if (cur && isHallOnly(cur.record.event.type)) return false;
    return true;
  }

  function clearReturnTimer(): void {
    if (returnTimer !== null) scheduler.clearTimeout(returnTimer);
    returnTimer = null;
  }

  /** research.started 演出完成：她已经从壁炉上去了（Requirement 1.1）。 */
  function startExcursion(cur: CurrentPerformance): void {
    if (excursion) return;
    excursionSeq += 1;
    const runId = cur.record.event.artifact?.run_id;
    excursion = {
      id: excursionSeq,
      theme: chooseRooftopTheme(cur.record.event.research_platforms, excursionSeq),
      source: cur.record.dataSource,
      ...(runId ? { runId } : {}),
      startedAt: clock.now(),
      phase: 'out',
    };
  }

  /** 队首是结束事件：先扣住，屋顶演回家；渲染层看不见时下一拍直接结束（Requirement 5.2）。 */
  function beginHoming(entry: QueueEntry, kind: ExcursionReturnKind): void {
    if (!excursion) return;
    const now = clock.now();
    const deadline = RETURN_DEADLINE_MS[kind];
    excursion = {
      ...excursion,
      phase: 'homing',
      homing: {
        eventId: entry.eventId,
        eventType: entry.record.event.type,
        kind,
        source: entry.record.dataSource,
        since: now,
        deadlineAt: now + deadline,
      },
    };
    const id = excursion.id;
    clearReturnTimer();
    returnTimer = scheduler.setTimeout(
      () => {
        returnTimer = null;
        completeReturn(id);
      },
      rooftopActiveNow() ? deadline : 0,
    );
    emit();
  }

  /** 她钻进烟囱（或等待到期）：给队首标返场开头，能播就立刻播（Requirement 5.4、7.4）。 */
  function completeReturn(id: number): void {
    if (disposed || !excursion || excursion.id !== id || excursion.phase !== 'homing' || !excursion.homing) return;
    const h = excursion.homing;
    clearReturnTimer();
    excursion = null;
    director.markReturn(h.eventId, h.kind);
    director.startNow();
    emit();
  }

  /** 用户换了来源：不再跟踪这一轮，她安静回到屋里（Requirement 1.6）。 */
  function endExcursionSilently(): void {
    if (!excursion) return;
    clearReturnTimer();
    excursion = null;
    director.resetFish();
  }

  const director = new DirectorQueue({
    clock,
    scheduler,
    startDelayMs: config.directorStartDelayMs,
    minPerformanceMs: config.minPerformanceMs,
    canPlay,
    gate: (entry) => {
      if (!excursion) return true;
      if (excursion.phase === 'homing') return false;
      const kind = returnKindFor(entry.record.event.type);
      if (!kind) return true;
      beginHoming(entry, kind);
      return false;
    },
    scriptOptions: (entry) => ({ suppressIntro: excursion !== null || entry.returnBefore !== undefined }),
    onCompleted: (cur) => {
      if (cur.record.event.type === 'research.started'&&cur.record.origin!=='pytorch') startExcursion(cur);
    },
    reviewHistory: () => archive.all(),
    persistQueue: (q) => {
      const ok = persistence.save(
        'queue',
        q.map(
          (e): QueueEntryJson => ({
            eventId: e.eventId,
            introBefore: e.introBefore,
            ...(e.returnBefore ? { returnBefore: e.returnBefore } : {}),
            ...(e.deliveredTogether ? { deliveredTogether:e.deliveredTogether } : {}),
            record: recordToJson(e.record),
          }),
        ),
      );
      if (ok) failing.queue = false;
      return ok;
    },
    persistPlayed: (p) => {
      const ok = persistence.save('played', p);
      if (ok) failing.played = false;
      return ok;
    },
    onPlayedPersistFailed: () => markPersistFailed('played'),
    onQueuePersistFailed: () => markPersistFailed('queue'),
    onChange: emit,
  });

  function saveArchive(): void {
    const ok = persistence.save('archive', archive.all().map(recordToJson));
    if (ok) {
      archiveDirty = false;
    } else {
      // 内存中保留；下次变化时重写全部记录（Requirement 8.8）
      archiveDirty = true;
      setNotice('archive_persist_failed');
    }
  }

  function savePending(): void {
    const ok = persistence.save(
      'pending',
      pending.entries.map((e): PendingEntryJson => ({ eventId: e.eventId, record: recordToJson(e.record) })),
    );
    if (ok) failing.pending = false;
    else markPersistFailed('pending');
  }

  function savePomodoro(): void {
    persistence.save('pomodoro', pomodoroToJson(pomodoro));
  }

  /** 缓冲开闸：先写队列，再写空缓冲（Requirement 11.6；design：Pending_Batch）。 */
  function releasePending(focusEnded=false): void {
    if (pending.entries.length === 0) return;
    let entries = pending.release(director.played, director.queuedIds());
    if(config.focusDaybook && focusEnded){
      const results=entries.filter(e=>isFocusResult(e.record));
      const lead=results[0];
      if(lead){
        const ids=results.map(e=>e.eventId);
        const grouped=new Set(ids);
        const localCount=results.filter(e=>e.record.origin==='pytorch').length;
        const deliveryKind=localCount===0?undefined:localCount===results.length?'pytorch' as const:'mixed' as const;
        focusDaybook={...focusDaybook,packet:{at:clock.now(),ids}};
        persistence.save('focusDaybook',focusDaybook);
        entries=entries.filter(e=>e===lead||!grouped.has(e.eventId))
          .map(e=>e===lead?{...e,deliveredTogether:ids.slice(1),deliveryKind}:e);
      }
    }
    director.enqueue(entries);
    savePending();
  }

  function countFocusRound(endsAt: number|undefined){
    if(!config.focusDaybook||endsAt===undefined)return;
    const day=localDay(endsAt);
    focusDaybook={...focusDaybook,rounds:{...focusDaybook.rounds,[day]:(focusDaybook.rounds[day]??0)+1}};
    persistence.save('focusDaybook',focusDaybook);
  }
  function loadFocusDaybook(){
    const saved=persistence.load('focusDaybook');
    focusDaybook=readDaybook(saved.status==='ok'?saved.data:null);
  }

  // ---------------------------------------------------------------- 接收
  function ingestParsed(input: AgentEvent, source: DataSource, opts?: { downgrade?: DowngradeReason; localTraining?:boolean }): IngestOutcome {
    if (disposed) return { kind: 'duplicate', eventId: input.event_id };
    // 统一成规范形态并再次校验：存档里的记录与刷新后恢复的记录形态一致
    const checked = parseAgentEvent(toCanonicalJson(input));
    if (!checked.ok) {
      addSystem({
        kind: 'unparseable',
        rawPreview: checked.error.rawPreview,
        path: checked.error.path,
        reason: checked.error.reason,
        source,
      });
      return { kind: 'unparseable', error: checked.error };
    }
    const event = checked.event;
    if (archive.has(event.event_id)) return { kind: 'duplicate', eventId: event.event_id };
    const draft: ArchiveRecord = { seq: nextSeq(), receivedAt: clock.now(), dataSource: source, event };
    if (opts?.downgrade) draft.downgrade = opts.downgrade;
    if (opts?.localTraining) draft.origin='pytorch';
    // 1. 先存档并完成写入尝试（Requirement 8.1）
    const record = archive.append(draft);
    saveArchive();
    // 2. 再路由（Requirement 11.1、11.7、11.8）
    let routedTo: 'pending' | 'queue' | 'record_only';
    if (event.type === 'system.disconnected' || director.played.has(event.event_id) ||
        (draft.origin==='pytorch'&&event.type!=='research.completed')) {
      routedTo = 'record_only';
    } else if (pomodoro.mode === 'focus' && focusQuiet) {
      pending.append(record);
      savePending();
      routedTo = 'pending';
    } else {
      director.enqueue([{ eventId:event.event_id,record,introBefore:false,deliveryKind:draft.origin }]);
      routedTo = 'queue';
      director.evaluate();
    }
    emit();
    return { kind: 'stored', record, routedTo };
  }

  function ingestRaw(raw: unknown, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome {
    const r = parseAgentEvent(raw);
    if (!r.ok) {
      addSystem({
        kind: 'unparseable',
        rawPreview: r.error.rawPreview,
        path: r.error.path,
        reason: r.error.reason,
        source,
      });
      return { kind: 'unparseable', error: r.error };
    }
    return ingestParsed(r.event, source, opts);
  }


  const sink: AdapterSink = { ingestRaw, ingestParsed };

  // ---------------------------------------------------------------- 适配器
  function finishDataset(counts: DatasetCounts, runMode: 'REPLAY' | 'TEST', sc?: TestScenarioId): void {
    const input: Extract<SystemEntryInput, { kind: 'replay_summary' }> = {
      kind: 'replay_summary',
      mode: runMode,
      emitted: counts.emitted,
      duplicateSkipped: counts.duplicateSkipped,
      invalidSkipped: counts.invalidSkipped,
    };
    if (sc) input.scenario = sc;
    // Focus 且静默开关开启时只写日志，不显示 Status_Notice（Requirement 7.12）
    if (!(pomodoro.mode === 'focus' && focusQuiet)) {
      setNotice('replay_summary', {
        mode: runMode,
        emitted: counts.emitted,
        duplicateSkipped: counts.duplicateSkipped,
        invalidSkipped: counts.invalidSkipped,
      });
    }
    addSystem(input);
  }

  const live = new LiveAdapter({
    clock,
    scheduler,
    eventSourceFactory: deps.eventSourceFactory,
    sink,
    url: config.liveUrl,
    silenceTimeoutMs: config.silenceTimeoutMs,
    openTimeoutMs: config.openTimeoutMs,
    backoffSeconds: config.backoffSeconds,
    onStateChange: emit,
  });
  const testAdapter = new TestAdapter({
    scheduler,
    intervalMs: config.replayIntervalMs,
    sink,
    now: () => clock.now(),
    onDone: (counts, sc) => finishDataset(counts, 'TEST', sc),
  });
  const replayAdapter = new ReplayAdapter({
    scheduler,
    intervalMs: config.replayIntervalMs,
    sink,
    onDone: (counts) => finishDataset(counts, 'REPLAY'),
  });

  function stopAdapters(): void {
    live.stop();
    testAdapter.stop();
    replayAdapter.stop();
  }

  function switchTo(next: ConnectionMode | null): void {
    stopAdapters();
    if (next !== mode) endExcursionSilently();
    mode = next;
    if (next === 'LIVE') live.start();
    if (next !== null) director.evaluate();
    emit();
  }

  function startReplayPrecheck(): void {
    if (mode === 'REPLAY' || replayChecking) return;
    const token = ++precheckToken;
    replayChecking = true;
    emit();
    void precheckReplaySnapshot(deps.fetchText, config.replaySnapshotUrl).then((result) => {
      if (disposed || token !== precheckToken) return;
      replayChecking = false;
      if (!result.ok) {
        // 预检失败：不切换模式，不发事件，绝不改用测试数据（Requirement 5.10、7.8）
        replayAvailable = false;
        replaySnapshot = null;
        setNotice('no_replay_snapshot');
        emit();
        return;
      }
      replaySnapshot = result.snapshot;
      replayAvailable = true;
      switchTo('REPLAY');
    });
  }

  // ---------------------------------------------------------------- 番茄钟
  function scheduleTick(): void {
    tickTimer = scheduler.setTimeout(() => {
      tickTimer = null;
      if (disposed) return;
      const r = tick(pomodoro, clock.now());
      if (r.transition) {
        const old=pomodoro;
        pomodoro = r.state;
        savePomodoro();
        if (r.transition.from === 'focus') {countFocusRound(old.endsAt);releasePending(true);}
        director.evaluate();
        emit();
      }
      scheduleTick();
    }, 1000);
  }

  // ---------------------------------------------------------------- 启动恢复
  function refreshSharedArchive(): void {
    const a = persistence.load('archive');
    if (a.status !== 'ok' || !Array.isArray(a.data)) return;
    const fresh = a.data.map(recordFromJson).filter((r): r is ArchiveRecord => r !== null && !archive.has(r.event.event_id));
    if (fresh.length) archive.restore(fresh);
    if (config.archiveReader) {
      loadFocusDaybook();
      const played = persistence.load('played');
      if (played.status === 'ok' && Array.isArray(played.data)) director.restore(played.data.filter((x): x is string => typeof x === 'string'), []);
    }
    if (fresh.length || config.archiveReader) emit();
  }

  function boot(): void {
    if (config.archiveReader) { refreshSharedArchive(); return; }
    if(config.focusDaybook)loadFocusDaybook();
    const bootSystem: SystemEntryInput[] = [];

    // 存档
    const a = persistence.load('archive');
    if (a.status === 'ok') {
      const list = Array.isArray(a.data) ? a.data : [];
      const records: ArchiveRecord[] = [];
      let dropped = Array.isArray(a.data) ? 0 : 1;
      for (const item of list) {
        const r = recordFromJson(item);
        if (r) records.push(r);
        else dropped += 1;
      }
      dropped += archive.restore(records);
      if (dropped > 0) setNotice('archive_partial_restore', { dropped });
    } else if (a.status === 'corrupt') {
      setNotice('archive_partial_restore', { dropped: 1 });
    }

    // 系统日志与 seq 计数器
    const s = persistence.load('syslog');
    if (s.status === 'ok' && Array.isArray(s.data)) {
      syslog = trimSyslog(
        s.data.map(systemEntryFromJson).filter((e): e is SystemEntry => e !== null).sort((x, y) => x.seq - y.seq),
      );
    }
    const maxSeq = Math.max(-1, ...archive.all().map((r) => r.seq), ...syslog.map((e) => e.seq));
    seqCounter = maxSeq + 1;

    // Played_Ledger → 队列 → 缓冲（Requirement 9.7）
    const p = persistence.load('played');
    const played = p.status === 'ok' && Array.isArray(p.data) ? p.data.filter((x): x is string => typeof x === 'string') : [];
    const lookup = (raw: unknown, target: 'queue' | 'pending'): ArchiveRecord | null => {
      if (typeof raw !== 'object' || raw === null) return null;
      const eventId = (raw as { eventId?: unknown }).eventId;
      if (typeof eventId !== 'string') return null;
      const rec = archive.get(eventId);
      if (!rec) {
        // 不凭空重建记录（design：错误场景）
        bootSystem.push({ kind: 'restore_dropped', target, eventId });
        return null;
      }
      return rec;
    };
    const q = persistence.load('queue');
    const queueEntries: QueueEntry[] = [];
    if (q.status === 'ok' && Array.isArray(q.data)) {
      for (const raw of q.data) {
        const rec = lookup(raw, 'queue');
        if (rec) {
          const rb = (raw as { returnBefore?: unknown }).returnBefore;
          const group=(raw as {deliveredTogether?:unknown}).deliveredTogether;
          const members=Array.isArray(group)?[...new Set(group.filter((id):id is string=>{
            if(typeof id!=='string'||id===rec.event.event_id)return false;
            const member=archive.get(id);
            return !!member&&isFocusResult(member);
          }))]:[];
          const origins=[rec,...members.map(id=>archive.get(id)!)];
          const localCount=origins.filter(r=>r.origin==='pytorch').length;
          const deliveryKind=localCount===0?undefined:localCount===origins.length?'pytorch' as const:'mixed' as const;
          queueEntries.push({
            eventId: rec.event.event_id,
            record: rec,
            ...(deliveryKind?{deliveryKind}:{}),
            introBefore: (raw as { introBefore?: unknown }).introBefore === true,
            ...(isFocusResult(rec)&&Array.isArray(group)?{deliveredTogether:members}:{}),
            ...(rb === 'normal' || rb === 'interrupted' ? { returnBefore: rb } : {}),
          });
        }
      }
    }
    director.restore(played, queueEntries);
    const pb = persistence.load('pending');
    const pendingEntries: PendingEntry[] = [];
    if (pb.status === 'ok' && Array.isArray(pb.data)) {
      for (const raw of pb.data) {
        const rec = lookup(raw, 'pending');
        if (rec && !director.queuedIds().has(rec.event.event_id)) {
          pendingEntries.push({ eventId: rec.event.event_id, record: rec });
        }
      }
    }
    pending.restore(pendingEntries, director.played);

    // 静默开关：缺失或损坏 → 开启（Requirement 11.12）
    const fq = persistence.load('focusQuiet');
    focusQuiet = fq.status === 'ok' && typeof fq.data === 'boolean' ? fq.data : true;

    // 番茄钟（可能触发释放：只把 Pending_Batch 移入 Director_Queue，不播放）
    const pm = persistence.load('pomodoro');
    const restored = restorePomodoro(pm.status === 'ok' ? pm.data : null, clock.now());
    pomodoro = restored.state;
    savePomodoro();
    // 重载时 Focus 已过期，或重载后处于 Release_Phase（或静默开关已关闭）且缓冲非空 → 开闸（Requirement 11.6）
    const buffering = pomodoro.mode === 'focus' && focusQuiet;
    if (restored.releaseOnBoot || (!buffering && pending.entries.length > 0)) {
      if(restored.releaseOnBoot && pm.status==='ok'){
        const end=(pm.data as {endsAt?:number}|null)?.endsAt;
        countFocusRound(end);
      }
      releasePending(restored.releaseOnBoot);
    }

    for (const e of bootSystem) addSystem(e);

    if (!persistence.available) setNotice('storage_unavailable');

    // 场景总是主客厅；连接模式为 null（IDLE · No source），跳过 director.evaluate()
    scene = INITIAL_SCENE;
    mode = null;
    if(config.focusDaybook)director.evaluate();
    scheduleTick();
  }

  boot();

  // ---------------------------------------------------------------- 快照
  function buildSnapshot(): EngineSnapshot {
    const liveState = live.state;
    return {
      scene,
      connection: {
        mode,
        live: liveState,
        replayAvailable,
        replayChecking,
        allowTest: config.allowTest,
      },
      pomodoro,
      focusQuiet,
      focusDaybook,
      archive: archive.all(),
      pending: pending.entries,
      queue: director.queue,
      played: director.played,
      current: director.current,
      board: director.board,
      fox: foxPose(mode, liveState),
      chimneySpark: pending.entries.length > 0,
      systemLog: syslog,
      replay: { running: testAdapter.running || replayAdapter.running, scenario },
      notice,
      persistence: { available: persistence.available, archiveDirty },
      excursion,
      rooftopActive: rooftopActiveNow(),
      fishAway:
        excursion !== null ||
        director.queue.some((e) => e.returnBefore !== undefined && e.eventId !== director.current?.eventId),
    };
  }

  return {
    sink,
    refreshSharedArchive,
    ingestPyTorchReport(report){
      if(disposed||!config.focusDaybook||config.archiveReader)return;
      const event=localTrainingEvent(report,clock.now());
      if(event)ingestParsed(event,'live',{localTraining:true});
    },
    now: () => clock.now(),
    getSnapshot() {
      if (!cached) cached = buildSnapshot();
      return cached;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setConnectionMode(next) {
      if (disposed) return;
      if (next === 'TEST' && !config.allowTest) return;
      if (next === 'REPLAY') {
        startReplayPrecheck();
        return;
      }
      // 选择其他来源会取消进行中的 REPLAY 预检
      precheckToken += 1;
      replayChecking = false;
      if (next === mode) {
        emit();
        return;
      }
      switchTo(next);
    },
    setTestScenario(id) {
      if (testAdapter.running) return;
      scenario = id;
      emit();
    },
    playDataset(testPlatforms) {
      if (disposed || testAdapter.running || replayAdapter.running) return;
      if (mode === 'TEST') testAdapter.play(scenario, testPlatforms);
      else if (mode === 'REPLAY' && replaySnapshot) replayAdapter.play(replaySnapshot);
      // IDLE 与 LIVE 下不发出任何数据集事件（Requirement 7.13）
      emit();
    },
    reconnectLive() {
      if (disposed) return;
      if (mode !== 'LIVE') {
        precheckToken += 1;
        replayChecking = false;
        switchTo('LIVE');
        return;
      }
      live.reconnectNow();
    },
    setPomodoroMode(next) {
      if (disposed) return;
      const prev = pomodoro;
      const now=clock.now();
      pomodoro = selectMode(next, now);
      savePomodoro();
      if (prev.mode === 'focus' && next !== 'focus') {
        if(prev.endsAt!==undefined&&now>=prev.endsAt)countFocusRound(prev.endsAt);
        releasePending(true);
      }
      director.evaluate();
      emit();
    },
    setFocusQuiet(on) {
      if (disposed) return;
      const prev = focusQuiet;
      focusQuiet = on;
      persistence.save('focusQuiet', on);
      if (prev && !on && pomodoro.mode === 'focus') releasePending();
      director.evaluate();
      emit();
    },
    setDesktopExterior(on){desktopExterior=on;if(!on)director.evaluate();},
    requestScene(to) {
      if (disposed) return;
      const next = requestSceneState(scene, to, clock.now(), config.transitionMs);
      if (next === scene) return;
      scene = next;
      transitionTimer = scheduler.setTimeout(() => {
        transitionTimer = null;
        scene = completeTransition(scene);
        if (scene.scene === 'main') director.evaluate();
        emit();
      }, config.transitionMs);
      emit();
    },
    completeExcursionReturn(excursionId) {
      completeReturn(excursionId);
    },
    dispose() {
      disposed = true;
      precheckToken += 1;
      clearReturnTimer();
      director.dispose();
      stopAdapters();
      if (tickTimer !== null) scheduler.clearTimeout(tickTimer);
      if (transitionTimer !== null) scheduler.clearTimeout(transitionTimer);
      tickTimer = null;
      transitionTimer = null;
      listeners.clear();
    },
  };
}
