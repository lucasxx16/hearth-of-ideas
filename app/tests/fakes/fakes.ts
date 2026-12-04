import type { Clock, EventSourceLike, FetchText, KeyValueStorage, Scheduler, TimerHandle } from '../../src/engine/ports';
import { MemoryStorage } from '../../src/engine/persistence/memory-storage';
import { createHearthEngine, type HearthEngine } from '../../src/engine/engine';
import type { EngineConfig } from '../../src/engine/ports';

/** 手动推进的时钟 + 定时器：按到期时间（相同则按注册顺序）执行回调。 */
export class FakeTime implements Clock, Scheduler {
  private t: number;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  constructor(start = Date.UTC(2026, 10, 20, 9, 0, 0)) {
    this.t = start;
  }

  now(): number {
    return this.t;
  }

  setTimeout(fn: () => void, ms: number): TimerHandle {
    const id = this.nextId++;
    this.timers.set(id, { at: this.t + Math.max(0, Number.isFinite(ms) ? ms : 0), fn });
    return id;
  }

  clearTimeout(handle: TimerHandle): void {
    this.timers.delete(typeof handle === 'number' ? handle : handle.id);
  }

  advance(ms: number): void {
    const target = this.t + ms;
    for (;;) {
      let bestId: number | null = null;
      let bestAt = Infinity;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && (timer.at < bestAt || (timer.at === bestAt && bestId !== null && id < bestId))) {
          bestId = id;
          bestAt = timer.at;
        }
      }
      if (bestId === null) break;
      const timer = this.timers.get(bestId) as { at: number; fn: () => void };
      this.timers.delete(bestId);
      this.t = Math.max(this.t, timer.at);
      timer.fn();
    }
    this.t = target;
  }
}

/** 记录每次写入的键与顺序，可按键注入写入失败或预置损坏内容。 */
export class RecordingStorage extends MemoryStorage implements KeyValueStorage {
  readonly writes: string[] = [];
  readonly failKeys = new Set<string>();
  failAll = false;

  override setItem(key: string, value: string): void {
    if (this.failAll || this.failKeys.has(key)) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.writes.push(key);
    super.setItem(key, value);
  }

  readData(key: string): unknown {
    const text = this.getItem(key);
    if (text === null) return undefined;
    return (JSON.parse(text) as { data: unknown }).data;
  }
}

export class FakeEventSource implements EventSourceLike {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  private readonly listeners = new Map<string, ((e: { data: string }) => void)[]>();

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: (e: { data: string }) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.onopen?.();
  }

  error(): void {
    this.onerror?.();
  }

  dispatch(type: string, data: string): void {
    for (const l of this.listeners.get(type) ?? []) l({ data });
  }
}

export interface Harness {
  time: FakeTime;
  storage: RecordingStorage;
  fetchCalls: string[];
  eventSources: FakeEventSource[];
  /** 设置快照响应；null 表示 404 */
  setSnapshot(text: string | null): void;
  create(): HearthEngine;
  /** 模拟刷新：dispose() 当前引擎，再用同一份存储新建 */
  refresh(engine: HearthEngine): HearthEngine;
}

export function createHarness(opts: { config?: Partial<EngineConfig>; storage?: RecordingStorage; time?: FakeTime } = {}): Harness {
  const time = opts.time ?? new FakeTime();
  const storage = opts.storage ?? new RecordingStorage();
  const fetchCalls: string[] = [];
  const eventSources: FakeEventSource[] = [];
  let snapshotText: string | null = null;
  const fetchText: FetchText = async (url) => {
    fetchCalls.push(url);
    return snapshotText === null ? { ok: false, status: 404 } : { ok: true, text: snapshotText };
  };
  const create = () =>
    createHearthEngine({
      clock: time,
      scheduler: time,
      storage,
      eventSourceFactory: (url) => {
        const es = new FakeEventSource(url);
        eventSources.push(es);
        return es;
      },
      fetchText,
      logger: { warn: () => undefined },
      config: { allowTest: true, ...opts.config },
    });
  return {
    time,
    storage,
    fetchCalls,
    eventSources,
    setSnapshot(text) {
      snapshotText = text;
    },
    create,
    refresh(engine) {
      engine.dispose();
      return create();
    },
  };
}

/** 等待已排队的 Promise 回调（用于 REPLAY 预检）。 */
export async function flushPromises(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

export interface PerformanceLog {
  starts: { eventId: string; startedAt: number }[];
  completions: string[];
  stop(): void;
}

/** 订阅引擎快照，记录每次演出开始与完成。 */
export function watchPerformances(engine: HearthEngine, log?: PerformanceLog): PerformanceLog {
  const out: PerformanceLog = log ?? { starts: [], completions: [], stop: () => undefined };
  let last = engine.getSnapshot().current;
  if (last && !out.starts.some((s) => s.eventId === last?.eventId && s.startedAt === last?.startedAt)) {
    out.starts.push({ eventId: last.eventId, startedAt: last.startedAt });
  }
  const unsubscribe = engine.subscribe(() => {
    const s = engine.getSnapshot();
    const cur = s.current;
    if (last && (!cur || cur.eventId !== last.eventId || cur.startedAt !== last.startedAt)) {
      if (s.played.has(last.eventId)) out.completions.push(last.eventId);
    }
    if (cur && (!last || cur.eventId !== last.eventId || cur.startedAt !== last.startedAt)) {
      out.starts.push({ eventId: cur.eventId, startedAt: cur.startedAt });
    }
    last = cur;
  });
  out.stop = unsubscribe;
  return out;
}
