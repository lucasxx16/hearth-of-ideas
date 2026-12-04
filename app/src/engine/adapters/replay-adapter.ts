import { parseIsoInstant } from '../contract/iso-time';
import { parseAgentEvent } from '../contract/parser';
import type { FetchText, Scheduler } from '../ports';
import type { AgentEvent } from '../types';
import { emitSequence } from './emitter';
import { countOutcome, type AdapterSink, type DatasetCounts } from './sink';

export interface ReplaySnapshot {
  /** 通过校验的事件，已按时刻升序稳定排序 */
  valid: readonly AgentEvent[];
  /** 未通过校验的原始条目 */
  invalid: readonly unknown[];
}

export type PrecheckResult = { ok: true; snapshot: ReplaySnapshot } | { ok: false };

/**
 * 只读预检同源快照：存在、是 JSON 数组且至少有一条事件通过校验才算有效（Requirement 5.10、7.8）。
 * 只在用户主动选择 REPLAY 时调用；启动时不检查（design D8）。
 */
export async function precheckReplaySnapshot(fetchText: FetchText, url: string): Promise<PrecheckResult> {
  let res: Awaited<ReturnType<FetchText>>;
  try {
    res = await fetchText(url);
  } catch {
    return { ok: false };
  }
  if (!res.ok) return { ok: false };
  let data: unknown;
  try {
    data = JSON.parse(res.text);
  } catch {
    return { ok: false };
  }
  if (!Array.isArray(data)) return { ok: false };
  const valid: { event: AgentEvent; index: number; at: number }[] = [];
  const invalid: unknown[] = [];
  data.forEach((raw, index) => {
    const r = parseAgentEvent(raw);
    if (r.ok) valid.push({ event: r.event, index, at: parseIsoInstant(r.event.timestamp) as number });
    else invalid.push(raw);
  });
  if (valid.length === 0) return { ok: false };
  // 按 timestamp 换算出的时刻升序；相同时刻保持快照中的原始顺序（Requirement 7.7）
  valid.sort((a, b) => (a.at !== b.at ? a.at - b.at : a.index - b.index));
  return { ok: true, snapshot: { valid: valid.map((v) => v.event), invalid } };
}

export class ReplayAdapter {
  private cancel: (() => void) | null = null;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      intervalMs: number;
      sink: AdapterSink;
      onDone(result: DatasetCounts): void;
    },
  ) {}

  get running(): boolean {
    return this.cancel !== null;
  }

  play(snapshot: ReplaySnapshot): boolean {
    if (this.cancel) return false;
    const counts: DatasetCounts = { emitted: 0, duplicateSkipped: 0, invalidSkipped: 0 };
    // 无效条目各记一条"无法解析"系统条目并计数（Requirement 4.5、7.9）
    for (const raw of snapshot.invalid) countOutcome(counts, this.deps.sink.ingestRaw(raw, 'replay'));
    let finished = false;
    const cancel = emitSequence(
      snapshot.valid,
      this.deps.intervalMs,
      this.deps.scheduler,
      (event) => {
        // 缺少来源链接的记录降级为 TEST（Requirement 5.5）
        const missingUrl = event.artifact !== undefined && event.artifact.source_url.trim() === '';
        const outcome = missingUrl
          ? this.deps.sink.ingestParsed(event, 'test', { downgrade: 'replay_missing_source_url' })
          : this.deps.sink.ingestParsed(event, 'replay');
        countOutcome(counts, outcome);
      },
      () => {
        finished = true;
        this.cancel = null;
        this.deps.onDone(counts);
      },
    );
    if (!finished) this.cancel = cancel;
    return true;
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
  }
}
