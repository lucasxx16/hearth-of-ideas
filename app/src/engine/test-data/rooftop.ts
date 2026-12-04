// 屋顶跑酷演示用的 TEST 场景（rooftop-run-chimney-return Requirement 8）。
// 全部是为演示交互而虚构的测试文本：标题以"测试样例 / Test sample："开头，source_url 只用示例域名或空字符串。
// 每次播放用新的 nonce 生成 event_id 与 run_id，方便反复演示（不与已存档的上一轮去重）。
import type { SceneryPlatform } from '../../rooftop/scenery';
import type { Verdict } from '../types';
import type { RawEvent } from './flows';

export const ROOFTOP_SCENARIO_IDS = ['rooftop_return', 'rooftop_empty', 'rooftop_interrupted'] as const;
export type RooftopScenarioId = (typeof ROOFTOP_SCENARIO_IDS)[number];

export function isRooftopScenario(id: string): id is RooftopScenarioId {
  return (ROOFTOP_SCENARIO_IDS as readonly string[]).includes(id);
}

interface StepSpec {
  type: string;
  /** 与上一条之间的间隔；第一条为 0 */
  afterMs: number;
  verdict?: Verdict;
  verdict_reason?: string;
}

interface RooftopSpec {
  slug: string;
  title: string;
  summary: string;
  source_url: string;
  steps: StepSpec[];
}

const TITLE_PREFIX = '测试样例 / Test sample：';
/** 出门后多久收到一条进度、再多久收到结束事件：留足时间接手玩一段 */
const PROGRESS_AFTER_MS = 10_000;
const END_AFTER_MS = 14_000;

const SPECS: Readonly<Record<RooftopScenarioId, RooftopSpec>> = {
  rooftop_return: {
    slug: 'rooftop-return',
    title: `${TITLE_PREFIX}屋顶跑酷演示——带回成果`,
    summary: '测试样例 / Test sample：用于演示"研究完成 → 沿回家路线钻烟囱 → 主厅倒栽葱返场 → 审稿收录"的虚构摘要，不代表真实检索结果。',
    source_url: 'https://example.com/test-sample/rooftop-return',
    steps: [
      { type: 'research.started', afterMs: 0 },
      { type: 'research.progress', afterMs: PROGRESS_AFTER_MS, verdict: 'pending', verdict_reason: '' },
      { type: 'research.completed', afterMs: END_AFTER_MS, verdict: 'pending', verdict_reason: '' },
      { type: 'review.started', afterMs: 1000, verdict: 'pending', verdict_reason: '' },
      {
        type: 'review.accepted',
        afterMs: 1000,
        verdict: 'accepted',
        verdict_reason: '测试样例：虚构的审稿理由——演示用稿件，予以收录。',
      },
    ],
  },
  rooftop_empty: {
    slug: 'rooftop-empty',
    title: `${TITLE_PREFIX}屋顶跑酷演示——没搜到，空手回来`,
    summary: '测试样例 / Test sample：检索完成但没有候选，这不是失败；小肥鱼空手回来。',
    source_url: '',
    steps: [
      { type: 'research.started', afterMs: 0 },
      { type: 'research.progress', afterMs: PROGRESS_AFTER_MS, verdict: 'pending', verdict_reason: '' },
      { type: 'research.empty', afterMs: END_AFTER_MS, verdict: 'empty', verdict_reason: '测试样例：检索完成，0 个候选。' },
    ],
  },
  rooftop_interrupted: {
    slug: 'rooftop-interrupted',
    title: `${TITLE_PREFIX}屋顶跑酷演示——研究中断`,
    summary: '测试样例 / Test sample：检索任务中途失败（虚构），用于演示中断返程。',
    source_url: 'https://example.org/test-sample/rooftop-interrupted',
    steps: [
      { type: 'research.started', afterMs: 0 },
      { type: 'research.progress', afterMs: PROGRESS_AFTER_MS, verdict: 'pending', verdict_reason: '' },
      {
        type: 'research.failed',
        afterMs: END_AFTER_MS,
        verdict: 'unknown',
        verdict_reason: '测试样例：虚构的失败原因——检索任务中途退出，没有产出。',
      },
    ],
  },
};

export interface BuiltScenario {
  events: RawEvent[];
  /** gapsMs[i]：第 i 条发出之后、第 i+1 条之前的间隔 */
  gapsMs: number[];
}

/** 生成一次播放用的事件：nonce 进入 event_id 与 run_id，时间戳从 baseMs 开始按间隔累加。 */
export function buildRooftopScenario(id: RooftopScenarioId, nonce: string, baseMs: number, testPlatforms?: readonly SceneryPlatform[]): BuiltScenario {
  const spec = SPECS[id];
  const runId = `test-run-${spec.slug}-${nonce}`;
  let at = baseMs;
  const events = spec.steps.map((step, i) => {
    at += step.afterMs;
    const timestamp = new Date(at).toISOString();
    const event: RawEvent = {
      event_id: `test-${spec.slug}-${nonce}-${String(i + 1).padStart(2, '0')}`,
      type: step.type,
      timestamp,
    };
    if (step.type === 'research.started' && testPlatforms?.length) event['research_platforms'] = [...testPlatforms];
    if (step.verdict !== undefined) {
      event['artifact'] = {
        run_id: runId,
        candidate_id: `test-cand-${spec.slug}-${nonce}`,
        title: spec.title,
        summary: spec.summary,
        source_url: spec.source_url,
        verdict: step.verdict,
        verdict_reason: step.verdict_reason ?? '',
        timestamp,
        is_replay: false,
      };
    }
    return event;
  });
  const gapsMs = spec.steps.map((_, i) => spec.steps[i + 1]?.afterMs ?? 0);
  return { events, gapsMs };
}
