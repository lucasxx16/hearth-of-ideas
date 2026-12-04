import type { TestScenarioId } from '../types';
import { FLOW_SPECS, buildFlowEvents, type RawEvent } from './flows';
import { ROOFTOP_SCENARIO_IDS, type RooftopScenarioId } from './rooftop';

export const FOCUS_REJECTION_EVENT_ID = 'test-focus-rejection-0001';

/** "专注期拒稿 / Focus rejection"：只有 1 条 review.rejected（Requirement 7.4、17.1）。 */
export const FOCUS_REJECTION_EVENT: RawEvent = {
  event_id: FOCUS_REJECTION_EVENT_ID,
  type: 'review.rejected',
  timestamp: '2026-11-19T20:30:00Z',
  artifact: {
    run_id: 'test-run-focus-rejection',
    candidate_id: 'test-cand-focus-rejection',
    title: '测试样例 / Test sample：专注期收到的一份拒稿',
    summary: '测试样例 / Test sample：用于纵向切片演示的虚构稿件——专注时静默存档，休息时由大葱企鹅扔进壁炉，档案仍保留原文。',
    source_url: 'https://example.com/test-sample/focus-rejection',
    verdict: 'rejected',
    verdict_reason: '测试样例：虚构的拒稿理由——结论缺少可核实的一手来源。',
    timestamp: '2026-11-19T20:30:00Z',
    is_replay: false,
  },
};

/** 固定内容的场景；屋顶场景每次播放现生成（见 ./rooftop.ts）。 */
export type StaticScenarioId = Exclude<TestScenarioId, RooftopScenarioId>;

export const TEST_SCENARIOS: Readonly<Record<StaticScenarioId, readonly RawEvent[]>> = {
  all_samples: FLOW_SPECS.flatMap((spec) => buildFlowEvents(spec)),
  focus_rejection: [FOCUS_REJECTION_EVENT],
};

export const TEST_SCENARIO_IDS: readonly TestScenarioId[] = ['all_samples', 'focus_rejection', ...ROOFTOP_SCENARIO_IDS];
