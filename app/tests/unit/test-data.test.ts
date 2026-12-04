import { describe, expect, it } from 'vitest';
import { parseAgentEvent } from '../../src/engine/contract/parser';
import { FOCUS_REJECTION_EVENT_ID, TEST_SCENARIOS } from '../../src/engine/test-data/scenarios';
import { FLOW_SPECS, buildFlowEvents } from '../../src/engine/test-data/flows';
import type { AgentEvent } from '../../src/engine/types';

const SAMPLE_MARK = '测试样例 / Test sample';

function parsedAll(): AgentEvent[] {
  return TEST_SCENARIOS.all_samples.map((raw) => {
    const r = parseAgentEvent(raw);
    if (!r.ok) throw new Error(`unparseable test event ${JSON.stringify(r.error)}`);
    return r.event;
  });
}

describe('测试样例数据集一致性（Requirements 5.6、7.1–7.4）', () => {
  it('每条事件都能通过 Event_Parser，event_id 唯一', () => {
    const events = parsedAll();
    expect(events).toHaveLength(30);
    expect(new Set(events.map((e) => e.event_id)).size).toBe(events.length);
    for (const raw of TEST_SCENARIOS.focus_rejection) expect(parseAgentEvent(raw).ok).toBe(true);
  });

  it('7.1：至少 4 条以 research.started 开头、共享 run_id 的流，四种结局各至少出现一次', () => {
    const endings = new Set<string>();
    for (const spec of FLOW_SPECS) {
      const flow = buildFlowEvents(spec).map((raw) => {
        const r = parseAgentEvent(raw);
        if (!r.ok) throw new Error('unparseable');
        return r.event;
      });
      expect(flow[0]?.type).toBe('research.started');
      const runIds = new Set(flow.filter((e) => e.artifact).map((e) => e.artifact?.run_id));
      expect(runIds.size).toBe(1);
      endings.add(flow[flow.length - 1]?.type ?? '');
    }
    for (const t of ['review.accepted', 'review.rejected', 'review.revision_requested', 'compliance.warning']) {
      expect(endings.has(t)).toBe(true);
    }
  });

  it('7.2：六种诚实状态类型都出现', () => {
    const types = new Set(parsedAll().map((e) => e.type));
    for (const t of ['research.empty', 'research.blocked', 'research.unknown', 'review.blocked', 'compliance.clear', 'compliance.unknown']) {
      expect(types.has(t as AgentEvent['type'])).toBe(true);
    }
  });

  it('7.3：title 或 summary 含"测试样例 / Test sample"，source_url 只用示例域名或空字符串', () => {
    const all = [...parsedAll(), ...TEST_SCENARIOS.focus_rejection.map((raw) => (parseAgentEvent(raw) as { event: AgentEvent }).event)];
    for (const e of all) {
      if (!e.artifact) continue;
      expect(e.artifact.title.includes(SAMPLE_MARK) || e.artifact.summary.includes(SAMPLE_MARK)).toBe(true);
      const url = e.artifact.source_url;
      expect(url === '' || /^https:\/\/example\.(com|org)\//.test(url)).toBe(true);
    }
  });

  it('7.4：专注期拒稿场景只有一条携带 rejected verdict 的 review.rejected', () => {
    const list = TEST_SCENARIOS.focus_rejection;
    expect(list).toHaveLength(1);
    const r = parseAgentEvent(list[0]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event.event_id).toBe(FOCUS_REJECTION_EVENT_ID);
    expect(r.event.type).toBe('review.rejected');
    expect(r.event.artifact?.verdict).toBe('rejected');
    expect(r.event.artifact?.verdict_reason.trim()).not.toBe('');
    expect(r.event.artifact?.source_url).toMatch(/^https:\/\/example\.com\//);
    // 与"全部示例"中的拒稿流 event_id 不同，先后回放不会互相去重
    expect(TEST_SCENARIOS.all_samples.some((x) => x['event_id'] === FOCUS_REJECTION_EVENT_ID)).toBe(false);
  });
});
