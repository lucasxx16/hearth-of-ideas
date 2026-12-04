// 引擎需要的全部外部能力都通过这些端口注入；测试注入假实现（design：运行时组合）。

export interface Clock {
  /** epoch 毫秒 */
  now(): number;
}

export type TimerHandle = number | { readonly id: number };

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

/** setItem 可能抛出（配额、隐私模式） */
export interface KeyValueStorage {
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

export type FetchText = (
  url: string,
) => Promise<{ ok: true; text: string } | { ok: false; status?: number }>;

export interface Logger {
  warn(message: string, ...detail: unknown[]): void;
}

export interface EngineConfig {
  /** 默认 https://bluefatfish.co.uk/api/events/stream */
  liveUrl: string;
  /** 同源真实历史快照 */
  replaySnapshotUrl: string;
  /** 默认 2000，合法范围 500–10000 */
  minPerformanceMs: number;
  replayIntervalMs: number;
  /** 场景转场时长；默认 950，加一帧渲染余量仍在 Requirement 1.3 的 1000 ms 上限内 */
  transitionMs: number;
  silenceTimeoutMs: number;
  openTimeoutMs: number;
  backoffSeconds: readonly number[];
  /** 合并同一时刻的多个触发 */
  directorStartDelayMs: number;
  /** TEST 来源只在开发构建中开放（main.tsx 传入 import.meta.env.DEV） */
  allowTest: boolean;
  archiveReader?: boolean;
  focusDaybook?: boolean;
}

export const DEFAULT_CONFIG: EngineConfig = {
  liveUrl: 'https://bluefatfish.co.uk/api/events/stream',
  replaySnapshotUrl: '/replay/snapshot.json',
  minPerformanceMs: 2000,
  replayIntervalMs: 1000,
  transitionMs: 950,
  silenceTimeoutMs: 30_000,
  openTimeoutMs: 30_000,
  backoffSeconds: [5, 10, 20, 40, 60],
  directorStartDelayMs: 250,
  allowTest: false,
};

export interface EngineDeps {
  clock: Clock;
  scheduler: Scheduler;
  /** null 表示 localStorage 不可用 */
  storage: KeyValueStorage | null;
  eventSourceFactory: EventSourceFactory;
  fetchText: FetchText;
  logger: Logger;
  config?: Partial<EngineConfig>;
}
