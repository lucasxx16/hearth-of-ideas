import type { SceneryPlatform } from '../../rooftop/scenery';
import type { Scheduler } from '../ports';
import { buildRooftopScenario, isRooftopScenario } from '../test-data/rooftop';
import { TEST_SCENARIOS } from '../test-data/scenarios';
import type { TestScenarioId } from '../types';
import { emitSequence } from './emitter';
import { countOutcome, type AdapterSink, type DatasetCounts } from './sink';

/** 内置测试样例，全部以 test 标记，载荷中的 is_replay 不影响分类（Requirement 5.3、5.6）。 */
export class TestAdapter {
  private cancel: (() => void) | null = null;
  private plays = 0;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      intervalMs: number;
      sink: AdapterSink;
      /** 屋顶场景用它生成本次播放的 nonce 与时间戳 */
      now(): number;
      onDone(result: DatasetCounts, scenario: TestScenarioId): void;
    },
  ) {}

  get running(): boolean {
    return this.cancel !== null;
  }

  /** 回放中重复调用直接忽略（Requirement 7.10）。 */
  play(scenario: TestScenarioId, testPlatforms?: readonly SceneryPlatform[]): boolean {
    if (this.cancel) return false;
    let events: readonly unknown[];
    let interval: number | ((index: number) => number) = this.deps.intervalMs;
    if (isRooftopScenario(scenario)) {
      // 每次播放都是新的一轮：nonce 由当前时刻与本会话播放次数组成，刷新后也不会与存档撞号
      this.plays += 1;
      const now = this.deps.now();
      const built = buildRooftopScenario(scenario, `${now.toString(36)}${this.plays.toString(36)}`, now, testPlatforms);
      events = built.events;
      interval = (i) => built.gapsMs[i] ?? this.deps.intervalMs;
    } else {
      events = TEST_SCENARIOS[scenario];
    }
    const counts: DatasetCounts = { emitted: 0, duplicateSkipped: 0, invalidSkipped: 0 };
    let finished = false;
    const cancel = emitSequence(
      events,
      interval,
      this.deps.scheduler,
      (raw) => countOutcome(counts, this.deps.sink.ingestRaw(raw, 'test')),
      () => {
        finished = true;
        this.cancel = null;
        this.deps.onDone(counts, scenario);
      },
    );
    if (!finished) this.cancel = cancel;
    return true;
  }

  /** 中途停止：取消剩余待发事件，已发事件保留，不生成摘要。 */
  stop(): void {
    this.cancel?.();
    this.cancel = null;
  }
}
