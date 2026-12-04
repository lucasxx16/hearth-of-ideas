import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isPlayable } from '../../src/engine/director/playable';
import type { HearthEngine } from '../../src/engine/engine';
import { PERSIST_KEYS } from '../../src/engine/persistence/keys';
import type { EventType, PomodoroMode, SceneId } from '../../src/engine/types';
import { createHarness, type Harness } from '../fakes/fakes';

type Op =
  | { k: 'ingest'; id: number; type: EventType }
  | { k: 'advance'; ms: number }
  | { k: 'scene'; to: SceneId }
  | { k: 'pomodoro'; m: PomodoroMode }
  | { k: 'quiet'; on: boolean }
  | { k: 'mode'; m: 'TEST' | null }
  | { k: 'refresh' };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      k: fc.constant('ingest' as const),
      id: fc.integer({ min: 0, max: 7 }),
      type: fc.constantFrom<EventType>('research.progress', 'review.rejected', 'compliance.clear', 'review.accepted', 'system.disconnected'),
    }),
  },
  { weight: 5, arbitrary: fc.record({ k: fc.constant('advance' as const), ms: fc.integer({ min: 0, max: 6000 }) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('scene' as const), to: fc.constantFrom<SceneId>('main', 'archive') }) },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('pomodoro' as const),
      m: fc.constantFrom<PomodoroMode>('focus', 'short_break', 'long_break', 'idle'),
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('quiet' as const), on: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('mode' as const), m: fc.constantFrom<'TEST' | null>('TEST', null) }) },
  { weight: 1, arbitrary: fc.constant({ k: 'refresh' as const }) },
);

function persisted(h: Harness, key: string): unknown {
  return h.storage.readData(key);
}

describe('Director_Queue', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 8: FIFO 与至多一次（跨刷新）
  it('Property 8: FIFO 与至多一次（Validates: Requirements 1.9, 9.1, 9.3–9.8, 9.10）', () => {
    let totalCompletions = 0;
    let midPerformanceRefreshes = 0;
    fc.assert(
      fc.property(fc.boolean(), fc.array(arbOp, { minLength: 5, maxLength: 60, size: 'max' }), (selectFirst, generated) => {
        const ops: Op[] = selectFirst ? [{ k: 'mode', m: 'TEST' }, ...generated] : generated;
        const h = createHarness();
        let e: HearthEngine = h.create();
        const ingestOrder: string[] = [];
        const completions: string[] = [];
        let selectedSinceRefresh = false;
        let last = e.getSnapshot().current;
        let unsubscribe: () => void = () => undefined;

        const watch = () => {
          last = e.getSnapshot().current;
          unsubscribe = e.subscribe(() => {
            const s = e.getSnapshot();
            const cur = s.current;
            const changed = (a: typeof cur, b: typeof cur) => !a || !b || a.eventId !== b.eventId || a.startedAt !== b.startedAt;
            if (last && changed(last, cur) && s.played.has(last.eventId)) completions.push(last.eventId);
            if (cur && (!last || changed(last, cur))) {
              // 不处于 Playable_State 时不开始新演出；刷新后未显式选择来源前不演出
              expect(selectedSinceRefresh).toBe(true);
              expect(
                isPlayable({ scene: s.scene, pomodoroMode: s.pomodoro.mode, focusQuiet: s.focusQuiet, connectionMode: s.connection.mode }),
              ).toBe(true);
              // 已演出的 event_id 不会再次开始
              const playedNow = (persisted(h, PERSIST_KEYS.played) as string[] | undefined) ?? [];
              expect(playedNow).not.toContain(cur.eventId);
              expect(completions).not.toContain(cur.eventId);
              // 上一条完成的事件已写入持久化 Played_Ledger 并已从持久化队列移除
              const queueNow = ((persisted(h, PERSIST_KEYS.queue) as { eventId: string }[] | undefined) ?? []).map((q) => q.eventId);
              for (const done of completions) {
                expect(playedNow).toContain(done);
                expect(queueNow).not.toContain(done);
              }
            }
            last = cur;
          });
        };
        watch();

        for (const op of ops) {
          switch (op.k) {
            case 'ingest': {
              const id = `ev-${op.id}`;
              const outcome = e.sink.ingestParsed({ event_id: id, type: op.type, timestamp: '2026-11-20T09:00:00Z' }, 'test');
              if (outcome.kind === 'stored' && op.type !== 'system.disconnected') ingestOrder.push(id);
              break;
            }
            case 'advance':
              h.time.advance(op.ms);
              break;
            case 'scene':
              e.requestScene(op.to);
              break;
            case 'pomodoro':
              e.setPomodoroMode(op.m);
              break;
            case 'quiet':
              e.setFocusQuiet(op.on);
              break;
            case 'mode':
              e.setConnectionMode(op.m);
              selectedSinceRefresh = op.m !== null;
              break;
            case 'refresh': {
              unsubscribe();
              if (e.getSnapshot().current) midPerformanceRefreshes += 1;
              e = h.refresh(e);
              selectedSinceRefresh = false;
              const s = e.getSnapshot();
              expect(s.connection.mode).toBeNull();
              expect(s.current).toBeNull();
              // 演出中途刷新的事件仍在持久化队列中、不在 Played_Ledger 中
              for (const q of s.queue) expect(s.played.has(q.eventId)).toBe(false);
              watch();
              break;
            }
          }
        }
        unsubscribe();
        // 完整演出的 event_id 没有重复，且是去重入队序列的前缀
        expect(new Set(completions).size).toBe(completions.length);
        expect(completions).toStrictEqual(ingestOrder.slice(0, completions.length));
        totalCompletions += completions.length;
        e.dispose();
      }),
      { numRuns: 300 },
    );
    // 生成的操作序列确实覆盖了完整演出与演出中途刷新，属性不是空转通过
    if (process.env['HEARTH_DEBUG']) console.log({ totalCompletions, midPerformanceRefreshes });
    expect(totalCompletions).toBeGreaterThan(0);
    expect(midPerformanceRefreshes).toBeGreaterThan(0);
  });
});
