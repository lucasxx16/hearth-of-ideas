import type { Clock, Scheduler, TimerHandle } from '../ports';
import type { ArchiveRecord, ExcursionReturnKind, QueueEntry } from '../types';
import {
  DEFAULT_BOARD,
  applyScript,
  scriptFor,
  type CharacterBoard,
  type PerformanceScript,
} from '../characters/scripts';
import { canStageClaude } from '../characters/review-attribution';
import { effectiveMinDuration } from './playable';

export interface CurrentPerformance {
  eventId: string;
  focusDelivery?: true;
  deliveryKind?: 'pytorch'|'mixed';
  record: ArchiveRecord;
  script: PerformanceScript;
  startedAt: number;
  /** max(script.naturalDurationMs, effectiveMinDuration) */
  durationMs: number;
  /** 演出开始前的角色板，渲染层据此按时间轴推进姿态 */
  boardBefore: CharacterBoard;
}

export interface DirectorDeps {
  clock: Clock;
  scheduler: Scheduler;
  startDelayMs: number;
  minPerformanceMs: number;
  canPlay(entry?:QueueEntry): boolean;
  /**
   * 可播放时、开始队首之前的放行判断（rooftop-run-chimney-return design R2）。
   * 返回 false 表示先扣住队首：不出队、不跳过，等调用方再次 evaluate / startNow。
   */
  gate?(entry: QueueEntry): boolean;
  /** 开始某条演出时的附加选项：小肥鱼不在屋里时忽略批次开场 */
  scriptOptions?(entry: QueueEntry): { suppressIntro?: boolean };
  /** 一条演出完成（已写 Played_Ledger 并出队）之后、衔接下一条之前 */
  onCompleted?(performance: CurrentPerformance): void;
  reviewHistory?(): readonly ArchiveRecord[];
  /** 返回 false 表示写入失败 */
  persistQueue(queue: readonly QueueEntry[]): boolean;
  persistPlayed(played: readonly string[]): boolean;
  onPlayedPersistFailed(): void;
  onQueuePersistFailed(): void;
  onChange(): void;
}

/**
 * FIFO 演出队列。队首在播放期间不出队；完成时先写 Played_Ledger、再出队并持久化，
 * 因此页面在演出中途刷新时，该事件仍在持久化队列队首，下次可播放时从头完整播放一次（Requirement 9）。
 * 完成由 Scheduler 按时长判定，不依赖动画回调（design D3）。
 */
export class DirectorQueue {
  private list: QueueEntry[] = [];
  private playedSet = new Set<string>();
  private playedOrder: string[] = [];
  private cur: CurrentPerformance | null = null;
  private boardState: CharacterBoard = DEFAULT_BOARD;
  private startTimer: TimerHandle | null = null;
  private completeTimer: TimerHandle | null = null;
  private readonly minMs: number;

  constructor(private readonly deps: DirectorDeps) {
    this.minMs = effectiveMinDuration(deps.minPerformanceMs);
  }

  get queue(): readonly QueueEntry[] {
    return this.list;
  }
  get current(): CurrentPerformance | null {
    return this.cur;
  }
  get played(): ReadonlySet<string> {
    return this.playedSet;
  }
  get playedList(): readonly string[] {
    return this.playedOrder;
  }
  get board(): CharacterBoard {
    return this.boardState;
  }

  queuedIds(): Set<string> {
    return new Set(this.list.flatMap(e=>[e.eventId,...(e.deliveredTogether??[])]));
  }

  /** 恢复顺序（Requirement 9.7）：先 Played_Ledger，再队列（过滤已演出与重复）。不触发播放。 */
  restore(played: readonly string[], queue: readonly QueueEntry[]): void {
    this.playedOrder = [...new Set(played)];
    this.playedSet = new Set(this.playedOrder);
    const seen = new Set<string>();
    this.list = queue.filter((e) => {
      if (this.playedSet.has(e.eventId) || seen.has(e.eventId)) return false;
      seen.add(e.eventId);
      for(const id of e.deliveredTogether??[]) seen.add(id);
      return true;
    });
  }

  /** 跳过 Played_Ledger 中或已在队列中的 event_id，只保留最早入队的那一条（Requirement 9.4）。 */
  enqueue(entries: readonly QueueEntry[]): void {
    const queued = this.queuedIds();
    const add: QueueEntry[] = [];
    for (const e of entries) {
      if (this.playedSet.has(e.eventId) || queued.has(e.eventId)) continue;
      queued.add(e.eventId);
      for(const id of e.deliveredTogether??[]) queued.add(id);
      add.push(e);
    }
    if (add.length === 0) return;
    this.list = [...this.list, ...add];
    if (!this.deps.persistQueue(this.list)) this.deps.onQueuePersistFailed();
    this.deps.onChange();
  }

  /** 空闲且可播放时，startDelayMs 后开始队首（合并同一时刻的多个触发）。 */
  evaluate(): void {
    if (this.cur !== null || this.startTimer !== null) return;
    if (!this.list.some(e=>this.deps.canPlay(e))) return;
    this.startTimer = this.deps.scheduler.setTimeout(() => {
      this.startTimer = null;
      this.tryStartHead();
    }, this.deps.startDelayMs);
  }

  /** 不等 startDelayMs，空闲且可播放时立即开始队首（返场接在屋顶钻烟囱之后，不能闪出一帧正立的空屋）。 */
  startNow(): void {
    if (this.cur !== null) return;
    if (this.startTimer !== null) {
      this.deps.scheduler.clearTimeout(this.startTimer);
      this.startTimer = null;
    }
    this.tryStartHead();
  }

  /** 给队列中的某条标记返场开头并持久化；找不到（已演出或已不在队列）时不做任何事。 */
  markReturn(eventId: string, kind: ExcursionReturnKind): boolean {
    const idx = this.list.findIndex((e) => e.eventId === eventId);
    if (idx < 0) return false;
    const entry = this.list[idx] as QueueEntry;
    if (entry.returnBefore === kind) return true;
    this.list = this.list.map((e, i) => (i === idx ? { ...e, returnBefore: kind } : e));
    if (!this.deps.persistQueue(this.list)) this.deps.onQueuePersistFailed();
    return true;
  }

  /** 安静结束出门时把小肥鱼放回默认待机（不影响其他角色与队列）。 */
  resetFish(): void {
    if (this.cur !== null) return;
    this.boardState = { ...this.boardState, fish: DEFAULT_BOARD.fish };
  }

  private tryStartHead(): boolean {
    if (this.cur !== null) return false;
    const entry = this.list.find(e=>this.deps.canPlay(e));
    if (!entry)return false;
    if (this.deps.gate && !this.deps.gate(entry)) return false;
    this.startHead(entry);
    return true;
  }

  private startHead(entry: QueueEntry): void {
    const opts = this.deps.scriptOptions?.(entry) ?? {};
    const script = scriptFor(entry.record, {
      withIntro: entry.introBefore && !opts.suppressIntro,
      ...(entry.returnBefore ? { withReturn: entry.returnBefore } : {}),
      claudeVerified: canStageClaude(entry.record, this.deps.reviewHistory?.() ?? []),
    });
    const durationMs = Math.max(script.naturalDurationMs, this.minMs);
    const boardBefore = { ...this.boardState, claude: DEFAULT_BOARD.claude };
    this.cur = {
      eventId: entry.eventId,
      ...(entry.deliveredTogether ? {focusDelivery:true as const} : {}),
      ...(entry.deliveryKind ? {deliveryKind:entry.deliveryKind} : {}),
      record: entry.record,
      script,
      startedAt: this.deps.clock.now(),
      durationMs,
      boardBefore,
    };
    this.boardState = applyScript(boardBefore, script);
    this.completeTimer = this.deps.scheduler.setTimeout(() => this.complete(), durationMs);
    this.deps.onChange();
  }

  private complete(): void {
    this.completeTimer = null;
    const cur = this.cur;
    if (!cur) return;
    // 1. 先写 Played_Ledger（写入失败时内存中仍保留，本会话不再重演；Requirement 9.11）
    const head=this.list.find(e=>e.eventId===cur.eventId);
    const delivered=[cur.eventId,...(head?.deliveredTogether??[])].filter(id=>!this.playedSet.has(id));
    if(delivered.length){
      this.playedSet=new Set([...this.playedSet,...delivered]);
      this.playedOrder=[...this.playedOrder,...delivered];
    }
    if (!this.deps.persistPlayed(this.playedOrder)) this.deps.onPlayedPersistFailed();
    // 2. 再把队首出队并持久化（Requirement 9.3）
    this.list = this.list.filter((e) => e.eventId !== cur.eventId);
    if (!this.deps.persistQueue(this.list)) this.deps.onQueuePersistFailed();
    this.cur = null;
    this.boardState = { ...this.boardState, claude: DEFAULT_BOARD.claude };
    this.deps.onCompleted?.(cur);
    // 3. 队列为空 → 回到默认状态；非空且可播 → 直接衔接下一条，不回默认（Requirement 12.16）
    if (this.list.length === 0) {
      this.boardState = DEFAULT_BOARD;
    } else if (this.tryStartHead()) {
      return;
    }
    this.deps.onChange();
  }

  dispose(): void {
    if (this.startTimer !== null) this.deps.scheduler.clearTimeout(this.startTimer);
    if (this.completeTimer !== null) this.deps.scheduler.clearTimeout(this.completeTimer);
    this.startTimer = null;
    this.completeTimer = null;
  }
}
