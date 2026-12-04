import type { Clock, EventSourceFactory, EventSourceLike, Scheduler, TimerHandle } from '../ports';
import { EVENT_TYPES, type LiveState } from '../types';
import { backoffDelaySeconds } from './backoff';
import type { AdapterSink } from './sink';

export interface LiveAdapterDeps {
  clock: Clock;
  scheduler: Scheduler;
  eventSourceFactory: EventSourceFactory;
  sink: AdapterSink;
  url: string;
  silenceTimeoutMs: number;
  openTimeoutMs: number;
  backoffSeconds: readonly number[];
  onStateChange(): void;
}

type DisconnectReason = 'error' | 'silence_timeout' | 'open_timeout';

/**
 * LIVE 适配器（Requirement 6）。
 * - 心跳必须以具名 SSE 事件 `heartbeat` 或普通 data 消息发送：注释行（`: ping`）不会派发给页面（design D7）。
 * - 出错时主动关闭原生 EventSource，自行按 5/10/20/40/60 秒退避重连。
 * - 每次从"已连接"或"连接中"转入"断线"只发出一条 system.disconnected；同一断线期间的重连失败不再发。
 * - 任何失败都只通过小z狐与日志如实呈现，不回退到其他模式。
 */
export class LiveAdapter {
  private es: EventSourceLike | null = null;
  private openTimer: TimerHandle | null = null;
  private silenceTimer: TimerHandle | null = null;
  private retryTimer: TimerHandle | null = null;
  private disconnectCounter = 0;
  private generation = 0;
  private s: LiveState = { status: 'off', attemptInFlight: false, failureIndex: 0 };

  constructor(private readonly deps: LiveAdapterDeps) {}

  get state(): LiveState {
    return this.s;
  }

  start(): void {
    this.stop();
    this.s = { status: 'connecting', attemptInFlight: false, failureIndex: 0 };
    this.connect();
    this.deps.onStateChange();
  }

  /** 6.7：立即重连并把退避重置为 5 秒。 */
  reconnectNow(): void {
    if (this.s.status !== 'disconnected') return;
    this.clear('retry');
    this.s = { ...this.s, failureIndex: 0, nextRetryAt: undefined };
    this.attempt();
  }

  /** 关闭连接、清除全部计时器，状态回到 Off（6.10）。 */
  stop(): void {
    this.generation += 1;
    this.closeSource();
    this.clear('open');
    this.clear('silence');
    this.clear('retry');
    if (this.s.status !== 'off') {
      this.s = { status: 'off', attemptInFlight: false, failureIndex: 0 };
    }
  }

  private clear(which: 'open' | 'silence' | 'retry'): void {
    const sch = this.deps.scheduler;
    if (which === 'open' && this.openTimer !== null) {
      sch.clearTimeout(this.openTimer);
      this.openTimer = null;
    }
    if (which === 'silence' && this.silenceTimer !== null) {
      sch.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (which === 'retry' && this.retryTimer !== null) {
      sch.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private closeSource(): void {
    if (this.es) {
      this.es.onopen = null;
      this.es.onerror = null;
      try {
        this.es.close();
      } catch {
        /* 忽略 */
      }
    }
    this.es = null;
  }

  private attempt(): void {
    this.s = { ...this.s, attemptInFlight: true, nextRetryAt: undefined };
    this.connect();
    this.deps.onStateChange();
  }

  private connect(): void {
    this.closeSource();
    const gen = ++this.generation;
    let es: EventSourceLike;
    try {
      es = this.deps.eventSourceFactory(this.deps.url);
    } catch {
      this.fail('error');
      return;
    }
    this.es = es;
    const alive = () => gen === this.generation;
    es.onopen = () => {
      if (!alive()) return;
      this.clear('open');
      this.s = { status: 'connected', attemptInFlight: false, failureIndex: 0 };
      this.armSilence();
      this.deps.onStateChange();
    };
    es.onerror = () => {
      if (!alive()) return;
      this.fail('error');
    };
    const onMessage = (type: string) => (e: { data: string }) => {
      if (!alive()) return;
      // 任何消息（包括无法解析的消息）都重置静默计时器（6.2）
      if (this.s.status === 'connected') this.armSilence();
      if (type === 'heartbeat') return;
      this.deps.sink.ingestRaw(e.data, 'live');
    };
    es.addEventListener('message', onMessage('message'));
    es.addEventListener('heartbeat', onMessage('heartbeat'));
    // 后端事件命名方式未确认：同时监听以 EventType 命名的具名事件
    for (const t of EVENT_TYPES) es.addEventListener(t, onMessage(t));
    this.clear('open');
    this.openTimer = this.deps.scheduler.setTimeout(() => {
      this.openTimer = null;
      if (alive()) this.fail('open_timeout');
    }, this.deps.openTimeoutMs);
  }

  private armSilence(): void {
    this.clear('silence');
    const gen = this.generation;
    this.silenceTimer = this.deps.scheduler.setTimeout(() => {
      this.silenceTimer = null;
      if (gen === this.generation) this.fail('silence_timeout');
    }, this.deps.silenceTimeoutMs);
  }

  private fail(reason: DisconnectReason): void {
    this.generation += 1;
    this.closeSource();
    this.clear('open');
    this.clear('silence');
    const wasUp = this.s.status === 'connected' || this.s.status === 'connecting';
    const failureIndex = this.s.status === 'disconnected' ? this.s.failureIndex : 0;
    const delayMs = backoffDelaySeconds(failureIndex, this.deps.backoffSeconds) * 1000;
    const now = this.deps.clock.now();
    this.s = { status: 'disconnected', attemptInFlight: false, failureIndex: failureIndex + 1, nextRetryAt: now + delayMs };
    if (wasUp) {
      this.disconnectCounter += 1;
      this.deps.sink.ingestParsed(
        {
          event_id: `live-disconnected-${now}-${this.disconnectCounter}`,
          type: 'system.disconnected',
          message: reason,
          timestamp: new Date(now).toISOString(),
        },
        'live',
      );
    }
    this.clear('retry');
    this.retryTimer = this.deps.scheduler.setTimeout(() => {
      this.retryTimer = null;
      if (this.s.status === 'disconnected') this.attempt();
    }, delayMs);
    this.deps.onStateChange();
  }
}
