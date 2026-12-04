// Requirement 17：专注时收到拒稿 → 刷新 → 休息时只演一次 → 档案室仍可查到原文与拒稿理由。
// 刷新 = dispose() 当前引擎，再用同一份 RecordingStorage 新建引擎。
// 启动默认 IDLE · No source：每次刷新后先断言 IDLE、无网络请求、无演出，再显式重新选择 TEST。
import { describe, expect, it } from 'vitest';
import { artifactKey, listScrolls, scrollMark } from '../../src/engine/archive/archive-query';
import type { HearthEngine } from '../../src/engine/engine';
import { PERSIST_KEYS } from '../../src/engine/persistence/keys';
import { toProvenanceView } from '../../src/engine/provenance/provenance-view';
import { FOCUS_REJECTION_EVENT, FOCUS_REJECTION_EVENT_ID } from '../../src/engine/test-data/scenarios';
import type { ArchiveRecord, ResearchArtifact } from '../../src/engine/types';
import { createHarness, watchPerformances, type Harness } from '../fakes/fakes';

const ID = FOCUS_REJECTION_EVENT_ID;
const PAYLOAD = FOCUS_REJECTION_EVENT['artifact'] as ResearchArtifact;

function recordOf(e: HearthEngine): ArchiveRecord {
  const matches = e.getSnapshot().archive.filter((r) => r.event.event_id === ID);
  expect(matches).toHaveLength(1);
  return matches[0] as ArchiveRecord;
}

function snapshotRecord(r: ArchiveRecord): unknown {
  return JSON.parse(JSON.stringify(r));
}

function persistedPlayed(h: Harness): string[] {
  return (h.storage.readData(PERSIST_KEYS.played) as string[] | undefined) ?? [];
}

function persistedIds(h: Harness, key: string): string[] {
  const data = (h.storage.readData(key) as { eventId: string }[] | undefined) ?? [];
  return data.map((d) => d.eventId);
}

/** 步骤 1–2：TEST（开发者显式选择）+ Focus + 静默开关开启，回放"专注期拒稿"。 */
function arriveDuringFocus(h: Harness): { engine: HearthEngine; recordAtStep2: unknown } {
  const e = h.create();
  // 1
  e.setConnectionMode('TEST');
  e.setPomodoroMode('focus');
  let s = e.getSnapshot();
  expect(s.connection.mode).toBe('TEST');
  expect(s.pomodoro.mode).toBe('focus');
  expect(s.focusQuiet).toBe(true);

  // 2（17.1、7.12）
  e.setTestScenario('focus_rejection');
  e.playDataset();
  s = e.getSnapshot();
  const record = recordOf(e);
  expect(record.dataSource).toBe('test');
  expect(record.event.type).toBe('review.rejected');
  expect(s.pending.map((p) => p.eventId)).toEqual([ID]);
  expect(s.queue).toHaveLength(0);
  expect(s.chimneySpark).toBe(true);
  expect(s.current).toBeNull();
  expect(s.scene.scene).toBe('main');
  expect(s.notice?.kind).not.toBe('replay_summary');
  // 摘要只写进日志系统条目
  expect(s.systemLog.filter((x) => x.kind === 'replay_summary')).toHaveLength(1);
  // 已同步写入本地存储，且存档早于缓冲
  const archiveJson = h.storage.readData(PERSIST_KEYS.archive) as { event: { event_id: string } }[];
  expect(archiveJson.map((r) => r.event.event_id)).toEqual([ID]);
  expect(persistedIds(h, PERSIST_KEYS.pending)).toEqual([ID]);
  expect(h.storage.writes.indexOf(PERSIST_KEYS.archive)).toBeLessThan(h.storage.writes.indexOf(PERSIST_KEYS.pending));
  // Focus 期间不演出
  h.time.advance(5_000);
  expect(e.getSnapshot().current).toBeNull();
  return { engine: e, recordAtStep2: snapshotRecord(record) };
}

/** 步骤 3：刷新后处于 IDLE；随后显式重新选择 TEST。 */
function refreshDuringFocus(h: Harness, engine: HearthEngine): HearthEngine {
  const fetchBefore = h.fetchCalls.length;
  const esBefore = h.eventSources.length;
  const e = h.refresh(engine);
  const s = e.getSnapshot();
  expect(s.connection.mode).toBeNull();
  expect(h.fetchCalls.length).toBe(fetchBefore);
  expect(h.eventSources.length).toBe(esBefore);
  expect(s.pomodoro.mode).toBe('focus');
  expect(s.archive.filter((r) => r.event.event_id === ID)).toHaveLength(1);
  expect(s.pending.map((p) => p.eventId)).toEqual([ID]);
  expect(s.played.has(ID)).toBe(false);
  expect(s.chimneySpark).toBe(true);
  h.time.advance(10_000);
  expect(e.getSnapshot().current).toBeNull();

  e.setConnectionMode('TEST');
  e.setTestScenario('focus_rejection');
  h.time.advance(10_000);
  expect(e.getSnapshot().current).toBeNull(); // 17.2：仍在 Focus 静默，不演出
  return e;
}

describe('Requirement 17 纵向切片：专注期拒稿一幕', () => {
  it('主线：缓冲 → 刷新 → 休息时只演一次 → 档案可查', () => {
    const h = createHarness();
    const { engine: e1, recordAtStep2 } = arriveDuringFocus(h);
    let e = refreshDuringFocus(h, e1);

    // 4（17.8）：再次回放同一 event_id，被去重
    e.playDataset();
    let s = e.getSnapshot();
    const summaries = s.systemLog.filter((x) => x.kind === 'replay_summary');
    const last = summaries[summaries.length - 1];
    expect(last && last.kind === 'replay_summary' && last.duplicateSkipped).toBe(1);
    expect(s.archive.filter((r) => r.event.event_id === ID)).toHaveLength(1);
    expect(s.pending.map((p) => p.eventId)).toEqual([ID]);
    expect(s.queue).toHaveLength(0);

    // 5（17.7）：手动切换到 Short_Break，开闸
    const log = watchPerformances(e);
    const releasedAt = h.time.now();
    e.setPomodoroMode('short_break');
    s = e.getSnapshot();
    expect(s.pending).toHaveLength(0);
    expect(s.queue[0]?.eventId).toBe(ID);
    expect(s.queue[0]?.introBefore).toBe(true);
    expect(s.chimneySpark).toBe(false);
    expect(persistedIds(h, PERSIST_KEYS.queue)).toEqual([ID]);
    expect(persistedIds(h, PERSIST_KEYS.pending)).toEqual([]);

    // 7（17.3）：3 秒内开始，大葱企鹅把手稿扔进壁炉
    h.time.advance(3_000);
    s = e.getSnapshot();
    expect(log.starts).toHaveLength(1);
    expect(log.starts[0]?.eventId).toBe(ID);
    expect((log.starts[0]?.startedAt ?? Infinity) - releasedAt).toBeLessThanOrEqual(3_000);
    const cur = s.current;
    expect(cur?.eventId).toBe(ID);
    expect(cur?.script.burn).toBe(true);
    expect(cur?.script.steps.some((st) => st.pose.state === 'penguin.toss_burn')).toBe(true);
    expect(cur?.script.steps[0]?.pose.state).toBe('fish.batch_entrance');
    expect(s.board.penguin.state).toBe('penguin.toss_burn');

    // 8（17.7）：完成后写入 Played_Ledger，出队，档案不变
    h.time.advance(cur?.durationMs ?? 0);
    s = e.getSnapshot();
    expect(s.current).toBeNull();
    expect(s.played.has(ID)).toBe(true);
    expect(persistedPlayed(h)).toContain(ID);
    expect(s.queue).toHaveLength(0);
    expect(persistedIds(h, PERSIST_KEYS.queue)).toEqual([]);
    expect(snapshotRecord(recordOf(e))).toEqual(recordAtStep2);
    expect(log.completions).toEqual([ID]);
    log.stop();

    // 9（17.4）：再次刷新，任一番茄钟模式下都不再演出
    e = h.refresh(e);
    expect(e.getSnapshot().connection.mode).toBeNull();
    const log2 = watchPerformances(e);
    h.time.advance(5_000);
    expect(log2.starts).toHaveLength(0);
    e.setConnectionMode('TEST');
    for (const m of ['focus', 'short_break', 'long_break', 'idle'] as const) {
      e.setPomodoroMode(m);
      h.time.advance(5_000);
    }
    expect(log2.starts).toHaveLength(0);
    expect(e.getSnapshot().played.has(ID)).toBe(true);
    log2.stop();

    // 10（17.5）：档案室里只有一个卷轴、显示焚毁标记，原文逐字一致
    e.requestScene('archive');
    // Requirement 1.3：点击后 1000 ms 内到达档案室
    h.time.advance(1000);
    s = e.getSnapshot();
    expect(s.scene.scene).toBe('archive');
    const key = artifactKey(PAYLOAD);
    const scrolls = listScrolls(s.archive).filter((x) => x.key === key);
    expect(scrolls).toHaveLength(1);
    const scroll = scrolls[0];
    if (!scroll) throw new Error('scroll missing');
    expect(scrollMark(scroll, s.played)).toBe('burned');
    const view = toProvenanceView(scroll.record, s.archive);
    if (!view) throw new Error('view missing');
    const field = (id: string) => view.fields.find((f) => f.field === id);
    expect(field('title')).toEqual({ field: 'title', display: { kind: 'raw', text: PAYLOAD.title } });
    expect(field('summary')).toEqual({ field: 'summary', display: { kind: 'raw', text: PAYLOAD.summary } });
    expect(field('verdict_reason')).toEqual({ field: 'verdict_reason', display: { kind: 'raw', text: PAYLOAD.verdict_reason } });
    expect(field('source_url')).toEqual({
      field: 'source_url',
      display: { kind: 'link', href: PAYLOAD.source_url, text: PAYLOAD.source_url },
    });
    expect(field('verdict')).toEqual({ field: 'verdict', verdict: 'rejected' });
    expect(view.dataSource).toBe('test');
    e.dispose();
  });

  it('分支 A（17.9）：演出中途刷新，事件仍在持久化队列队首，重新选择 TEST 后从头完整播放一次', () => {
    const h = createHarness();
    const { engine: e1, recordAtStep2 } = arriveDuringFocus(h);
    let e = refreshDuringFocus(h, e1);

    e.setPomodoroMode('short_break');
    h.time.advance(400); // 250 ms 后开始
    const started = e.getSnapshot().current;
    expect(started?.eventId).toBe(ID);
    h.time.advance(1_000); // 演出进行中（约 3.9 s）

    // 演出中途刷新
    e = h.refresh(e);
    let s = e.getSnapshot();
    expect(s.connection.mode).toBeNull();
    expect(s.queue[0]?.eventId).toBe(ID);
    expect(persistedIds(h, PERSIST_KEYS.queue)[0]).toBe(ID);
    expect(s.pending).toHaveLength(0);
    expect(s.played.has(ID)).toBe(false);
    expect(persistedPlayed(h)).not.toContain(ID);
    expect(s.chimneySpark).toBe(false);
    const log = watchPerformances(e);
    h.time.advance(10_000);
    expect(log.starts).toHaveLength(0); // IDLE 不播放持久化队列

    // 显式重新选择 TEST，处于 Playable_State（Short_Break 已恢复）
    const selectedAt = h.time.now();
    e.setConnectionMode('TEST');
    h.time.advance(3_000);
    expect(log.starts).toHaveLength(1);
    expect((log.starts[0]?.startedAt ?? Infinity) - selectedAt).toBeLessThanOrEqual(3_000);
    const cur = e.getSnapshot().current;
    expect(cur?.eventId).toBe(ID);
    expect(cur?.script.steps[0]?.pose.state).toBe('fish.batch_entrance'); // 从头播放（含开场）
    h.time.advance(cur?.durationMs ?? 0);
    s = e.getSnapshot();
    expect(log.completions).toEqual([ID]);
    expect(s.played.has(ID)).toBe(true);
    expect(s.queue).toHaveLength(0);
    expect(snapshotRecord(recordOf(e))).toEqual(recordAtStep2);

    // 之后任意刷新都不再演出
    log.stop();
    e = h.refresh(e);
    const log2 = watchPerformances(e);
    e.setConnectionMode('TEST');
    h.time.advance(20_000);
    expect(log2.starts).toHaveLength(0);
    e.dispose();
  });
});
