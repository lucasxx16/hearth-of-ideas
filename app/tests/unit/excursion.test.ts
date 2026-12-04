import { describe, expect, it } from 'vitest';
import { RETURN_MS, scriptFor } from '../../src/engine/characters/scripts';
import type { HearthEngine } from '../../src/engine/engine';
import { RETURN_DEADLINE_MS, returnKindFor } from '../../src/engine/excursion';
import { PERSIST_KEYS } from '../../src/engine/persistence/keys';
import type { AgentEvent, ArchiveRecord, EventType, Verdict } from '../../src/engine/types';
import { createHarness, watchPerformances, type Harness } from '../fakes/fakes';

const VERDICT: Partial<Record<EventType, Verdict>> = {
  'research.completed': 'pending',
  'research.empty': 'empty',
  'research.unknown': 'unknown',
  'research.blocked': 'blocked',
  'research.failed': 'unknown',
  'review.accepted': 'accepted',
};

function ev(id: string, type: EventType): AgentEvent {
  const e: AgentEvent = { event_id: id, type, timestamp: '2026-11-24T09:00:00Z' };
  if (type !== 'research.started' && type !== 'system.disconnected') {
    e.artifact = {
      run_id: 'run-1',
      candidate_id: 'cand-1',
      title: '测试样例 / Test sample：屋顶',
      summary: '测试样例 / Test sample',
      source_url: 'https://example.com/test-sample/x',
      verdict: VERDICT[type] ?? 'pending',
      verdict_reason: '',
      timestamp: '2026-11-24T09:00:00Z',
      is_replay: false,
    };
  }
  return e;
}

function setup(): { h: Harness; e: HearthEngine } {
  const h = createHarness();
  const e = h.create();
  e.setConnectionMode('TEST');
  return { h, e };
}

/** 让 research.started 演完：250 ms 起播 + 2000 ms 最短演出 */
function sendOut(h: Harness, e: HearthEngine, id = 'go'): void {
  e.sink.ingestParsed(ev(id, 'research.started'), 'test');
  h.time.advance(2300);
}

describe('小肥鱼出门与返程（rooftop-run-chimney-return）', () => {
  it('research.started 演完才出门，出门后屋顶可见、主厅不画小肥鱼', () => {
    const { h, e } = setup();
    e.sink.ingestParsed(ev('go', 'research.started'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().current?.eventId).toBe('go');
    expect(e.getSnapshot().excursion).toBeNull();
    h.time.advance(2000);
    const s = e.getSnapshot();
    expect(s.current).toBeNull();
    expect(s.excursion?.phase).toBe('out');
    expect(s.excursion?.source).toBe('test');
    expect(s.rooftopActive).toBe(true);
    expect(s.fishAway).toBe(true);
  });

  it('专注且静默时不出门、不切屋顶；休息开闸后照常出门', () => {
    const { h, e } = setup();
    e.setPomodoroMode('focus');
    e.sink.ingestParsed(ev('go', 'research.started'), 'test');
    h.time.advance(5000);
    expect(e.getSnapshot().pending).toHaveLength(1);
    expect(e.getSnapshot().excursion).toBeNull();
    expect(e.getSnapshot().rooftopActive).toBe(false);
    e.setPomodoroMode('short_break');
    h.time.advance(4000);
    expect(e.getSnapshot().excursion?.phase).toBe('out');
    expect(e.getSnapshot().rooftopActive).toBe(true);
  });

  it('出门期间进入专注：屋顶收起、她仍在外面；离开专注后屋顶回来', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.setPomodoroMode('focus');
    expect(e.getSnapshot().excursion?.phase).toBe('out');
    expect(e.getSnapshot().rooftopActive).toBe(false);
    expect(e.getSnapshot().fishAway).toBe(true);
    e.setPomodoroMode('idle');
    expect(e.getSnapshot().rooftopActive).toBe(true);
  });

  it('结束事件到队首时先扣住：进入 homing，回调后立即开演返场，且返场开头', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    h.time.advance(1000);
    let s = e.getSnapshot();
    expect(s.current).toBeNull();
    expect(s.excursion?.phase).toBe('homing');
    expect(s.excursion?.homing).toMatchObject({ eventId: 'done', kind: 'normal', eventType: 'research.completed' });
    expect(s.queue[0]?.eventId).toBe('done');
    const id = s.excursion?.id as number;
    e.completeExcursionReturn(id + 99); // 不符的 id 被忽略
    expect(e.getSnapshot().excursion?.phase).toBe('homing');
    e.completeExcursionReturn(id);
    s = e.getSnapshot();
    expect(s.excursion).toBeNull();
    expect(s.current?.eventId).toBe('done');
    expect(s.current?.startedAt).toBe(h.time.now()); // 不等 startDelay
    expect(s.current?.script.withReturn).toBe('normal');
    expect(s.current?.script.steps[0]).toMatchObject({ atMs: 0, durationMs: RETURN_MS, pose: { state: 'fish.chimney_return' } });
    const back = s.current?.script.steps.find((x) => x.pose.state === 'fish.back_manuscript');
    expect(back?.atMs).toBe(RETURN_MS);
    expect(back?.pose.props).toContain('paper.manuscript');
    expect(s.current?.script.steps.some((x) => x.pose.state === 'fish.entrance_manuscript')).toBe(false);
    expect(s.fishAway).toBe(false);
  });

  it('渲染层不回调时到期自己前进（队列不会卡住）', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().excursion?.phase).toBe('homing');
    // homing 在 ingest + 250 ms 开始，Deadline 在其后 16 s
    h.time.advance(RETURN_DEADLINE_MS.normal - 100);
    expect(e.getSnapshot().current).toBeNull();
    h.time.advance(200);
    expect(e.getSnapshot().current?.eventId).toBe('done');
    expect(e.getSnapshot().current?.script.withReturn).toBe('normal');
  });

  it('返程类型：失败与被拦截演 🗿，超时/不明与没搜到走正常返程', () => {
    expect(returnKindFor('research.failed')).toBe('interrupted');
    expect(returnKindFor('research.blocked')).toBe('interrupted');
    expect(returnKindFor('research.unknown')).toBe('normal');
    expect(returnKindFor('research.empty')).toBe('normal');
    expect(returnKindFor('research.completed')).toBe('normal');
    expect(returnKindFor('system.disconnected')).toBeNull();
    expect(returnKindFor('research.progress')).toBeNull();
    for (const type of ['research.failed', 'research.blocked'] as const) {
      const { h, e } = setup();
      sendOut(h, e);
      e.sink.ingestParsed(ev('end', type), 'test');
      h.time.advance(300);
      expect(e.getSnapshot().excursion?.homing?.kind).toBe('interrupted');
      h.time.advance(RETURN_DEADLINE_MS.interrupted);
      expect(e.getSnapshot().current?.script.withReturn).toBe('interrupted');
    }
  });

  it('没搜到就空手回来：返场与之后的步骤都不带手稿', () => {
    const rec: ArchiveRecord = { seq: 0, receivedAt: 0, dataSource: 'test', event: ev('x', 'research.empty') };
    const script = scriptFor(rec, { withIntro: false, withReturn: 'normal' });
    for (const s of script.steps) expect(s.pose.props ?? []).not.toContain('paper.manuscript');
    expect(script.steps.map((s) => s.pose.state)).toEqual(['fish.chimney_return', 'fish.searched_empty']);
    const failed = scriptFor({ ...rec, event: ev('y', 'research.failed') }, { withIntro: true, withReturn: 'interrupted' });
    expect(failed.steps.map((s) => s.pose.state)).toEqual(['fish.chimney_return', 'fish.back_empty_handed']);
    expect(failed.effects.find((x) => x.vfx === 'smoke')?.atMs).toBe(RETURN_MS);
    expect(failed.steps.some((s) => s.pose.state === 'fish.batch_entrance')).toBe(false);
  });

  it('短暂掉线不提前收工：system.disconnected 与 LIVE 断线都不改变出门状态', () => {
    const { h, e } = setup();
    sendOut(h, e);
    const before = e.getSnapshot().excursion;
    e.sink.ingestParsed(ev('blip', 'system.disconnected'), 'test');
    h.time.advance(3000);
    expect(e.getSnapshot().excursion).toEqual(before);

    const h2 = createHarness();
    const e2 = h2.create();
    e2.setConnectionMode('LIVE');
    const es = h2.eventSources[0]!;
    es.open();
    es.dispatch('message', JSON.stringify(ev('go-live', 'research.started')));
    h2.time.advance(2300);
    expect(e2.getSnapshot().excursion?.source).toBe('live');
    es.error();
    h2.time.advance(6000);
    expect(e2.getSnapshot().connection.live.status).not.toBe('connected');
    expect(e2.getSnapshot().excursion?.phase).toBe('out');
    e2.reconnectLive();
    expect(e2.getSnapshot().excursion?.phase).toBe('out');
    e2.dispose();
  });

  it('切换来源：安静结束出门，之后的结束事件走原有入场', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.setConnectionMode('TEST'); // 重复选择同一来源不算切换
    expect(e.getSnapshot().excursion?.phase).toBe('out');
    e.setConnectionMode(null);
    expect(e.getSnapshot().excursion).toBeNull();
    expect(e.getSnapshot().board.fish.state).toBe('fish.idle');
    e.setConnectionMode('TEST');
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().current?.script.withReturn).toBeUndefined();
    expect(e.getSnapshot().current?.script.steps[0]?.pose.state).toBe('fish.entrance_manuscript');
  });

  it('出门期间只能在屋里看的演出：暂时切回主厅，演完再回屋顶', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.sink.ingestParsed(ev('lic', 'compliance.clear'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().current?.eventId).toBe('lic');
    expect(e.getSnapshot().rooftopActive).toBe(false);
    expect(e.getSnapshot().fishAway).toBe(true);
    h.time.advance(2300);
    expect(e.getSnapshot().current).toBeNull();
    expect(e.getSnapshot().rooftopActive).toBe(true);
    // research.progress 留在屋顶上演
    e.sink.ingestParsed(ev('think', 'research.progress'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().current?.eventId).toBe('think');
    expect(e.getSnapshot().rooftopActive).toBe(true);
  });

  it('专注但静默开关关闭：不显示屋顶，结束事件直接开演返场', () => {
    const { h, e } = setup();
    e.setFocusQuiet(false);
    e.setPomodoroMode('focus');
    sendOut(h, e);
    expect(e.getSnapshot().excursion?.phase).toBe('out');
    expect(e.getSnapshot().rooftopActive).toBe(false);
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    h.time.advance(300);
    expect(e.getSnapshot().current?.eventId).toBe('done');
    expect(e.getSnapshot().current?.script.withReturn).toBe('normal');
  });

  it('切到档案室时返程等待到期，回到主厅后返场照样开头；FIFO 不变', () => {
    const { h, e } = setup();
    const log = watchPerformances(e);
    sendOut(h, e);
    e.sink.ingestParsed(ev('think', 'research.progress'), 'test');
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    e.sink.ingestParsed(ev('rev', 'review.accepted'), 'test');
    h.time.advance(2400); // progress 演完，done 进入 homing
    expect(e.getSnapshot().excursion?.phase).toBe('homing');
    e.requestScene('archive');
    h.time.advance(RETURN_DEADLINE_MS.normal + 1000);
    expect(e.getSnapshot().excursion).toBeNull();
    expect(e.getSnapshot().current).toBeNull();
    expect(e.getSnapshot().fishAway).toBe(true); // 已钻进烟囱，等主厅
    e.requestScene('main');
    h.time.advance(1300);
    expect(e.getSnapshot().current?.eventId).toBe('done');
    expect(e.getSnapshot().current?.script.withReturn).toBe('normal');
    h.time.advance(20_000);
    log.stop();
    expect(log.completions).toEqual(['go', 'think', 'done', 'rev']);
  });

  it('刷新：出门状态不持久化，已标记返场的队首在持久化队列中保留标记', () => {
    const { h, e } = setup();
    sendOut(h, e);
    e.sink.ingestParsed(ev('done', 'research.completed'), 'test');
    h.time.advance(300);
    e.requestScene('archive'); // 钻进烟囱后不能立刻播
    h.time.advance(RETURN_DEADLINE_MS.normal + 1000);
    const q = h.storage.readData(PERSIST_KEYS.queue) as { eventId: string; returnBefore?: string }[];
    expect(q[0]).toMatchObject({ eventId: 'done', returnBefore: 'normal' });
    const e2 = h.refresh(e);
    expect(e2.getSnapshot().excursion).toBeNull();
    expect(e2.getSnapshot().queue[0]?.returnBefore).toBe('normal');
    e2.setConnectionMode('TEST');
    h.time.advance(300);
    expect(e2.getSnapshot().current?.script.withReturn).toBe('normal');
    e2.dispose();
  });

  it('TEST 屋顶场景：每次播放生成新的 event_id，结束事件到达时她在外面', () => {
    const { h, e } = setup();
    e.setTestScenario('rooftop_interrupted');
    e.playDataset();
    h.time.advance(3000);
    expect(e.getSnapshot().excursion?.phase).toBe('out');
    h.time.advance(30_000);
    const first = e.getSnapshot().archive.filter((r) => r.event.type === 'research.failed');
    expect(first).toHaveLength(1);
    expect(first[0]?.dataSource).toBe('test');
    h.time.advance(30_000);
    e.playDataset();
    h.time.advance(60_000);
    const ids = e.getSnapshot().archive.map((r) => r.event.event_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(e.getSnapshot().archive.filter((r) => r.event.type === 'research.failed')).toHaveLength(2);
  });
});
