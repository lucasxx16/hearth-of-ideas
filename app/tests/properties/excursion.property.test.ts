import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isPlayable } from '../../src/engine/director/playable';
import type { HearthEngine } from '../../src/engine/engine';
import { returnKindFor } from '../../src/engine/excursion';
import type { EventType, PomodoroMode, SceneId } from '../../src/engine/types';
import { createHarness } from '../fakes/fakes';

type Op =
  | { k: 'ingest'; id: number; type: EventType }
  | { k: 'advance'; ms: number }
  | { k: 'arrive' }
  | { k: 'scene'; to: SceneId }
  | { k: 'pomodoro'; m: PomodoroMode }
  | { k: 'quiet'; on: boolean }
  | { k: 'mode'; m: 'TEST' | null }
  | { k: 'refresh' };

const TYPES: EventType[] = [
  'research.started',
  'research.started',
  'research.progress',
  'research.completed',
  'research.empty',
  'research.failed',
  'research.blocked',
  'review.accepted',
  'compliance.clear',
  'system.disconnected',
];

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ k: fc.constant('ingest' as const), id: fc.integer({ min: 0, max: 9 }), type: fc.constantFrom(...TYPES) }) },
  { weight: 6, arbitrary: fc.record({ k: fc.constant('advance' as const), ms: fc.integer({ min: 0, max: 9000 }) }) },
  { weight: 2, arbitrary: fc.constant({ k: 'arrive' as const }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('scene' as const), to: fc.constantFrom<SceneId>('main', 'archive') }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('pomodoro' as const), m: fc.constantFrom<PomodoroMode>('focus', 'short_break', 'idle') }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('quiet' as const), on: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('mode' as const), m: fc.constantFrom<'TEST' | null>('TEST', 'TEST', null) }) },
  { weight: 1, arbitrary: fc.constant({ k: 'refresh' as const }) },
);

describe('Excursion 与 Director_Queue', () => {
  // Feature: rooftop-run-chimney-return, Requirement 7.3、7.4
  it('混入出门、返程、切房、番茄钟、切来源与刷新时，FIFO 与至多一次仍成立，返场只在她确实出门后出现', () => {
    let returns = 0;
    fc.assert(
      fc.property(fc.array(arbOp, { minLength: 8, maxLength: 70, size: 'max' }), (generated) => {
        const ops: Op[] = [{ k: 'mode', m: 'TEST' }, ...generated];
        const h = createHarness();
        let e: HearthEngine = h.create();
        const ingestOrder: string[] = [];
        const completions: string[] = [];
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
              expect(isPlayable({ scene: s.scene, pomodoroMode: s.pomodoro.mode, focusQuiet: s.focusQuiet, connectionMode: s.connection.mode })).toBe(true);
              expect(completions).not.toContain(cur.eventId);
              // 返程等待期间不开演任何条目
              expect(s.excursion?.phase).not.toBe('homing');
              // 返场开头只出现在结束事件上
              if (cur.script.withReturn) {
                returns += 1;
                expect(returnKindFor(cur.record.event.type)).toBe(cur.script.withReturn);
                expect(cur.script.steps[0]?.pose.state).toBe('fish.chimney_return');
              }
              // 她不在屋里时不演批次开场
              if (s.excursion) expect(cur.script.steps.some((x) => x.pose.state === 'fish.batch_entrance')).toBe(false);
            }
            if (s.rooftopActive) {
              expect(s.excursion).not.toBeNull();
              expect(s.pomodoro.mode).not.toBe('focus');
              expect(s.scene.scene).toBe('main');
            }
            last = cur;
          });
        };
        watch();
        for (const op of ops) {
          switch (op.k) {
            case 'ingest': {
              const id = `ev-${op.id}`;
              const outcome = e.sink.ingestParsed({ event_id: id, type: op.type, timestamp: '2026-11-24T09:00:00Z' }, 'test');
              if (outcome.kind === 'stored' && op.type !== 'system.disconnected') ingestOrder.push(id);
              break;
            }
            case 'advance':
              h.time.advance(op.ms);
              break;
            case 'arrive': {
              const x = e.getSnapshot().excursion;
              if (x) e.completeExcursionReturn(x.id);
              break;
            }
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
              break;
            case 'refresh':
              unsubscribe();
              e = h.refresh(e);
              expect(e.getSnapshot().excursion).toBeNull();
              e.setConnectionMode('TEST');
              watch();
              break;
          }
        }
        // 收尾：回到可播放状态并等足够久，所有已入队条目都应演完（不会被返程卡住）
        e.setConnectionMode('TEST');
        e.setPomodoroMode('idle');
        h.time.advance(2000); // 等进行中的转场结束，再回主客厅
        e.requestScene('main');
        for (let i = 0; i < 40; i += 1) h.time.advance(20_000);
        unsubscribe();
        expect(new Set(completions).size).toBe(completions.length);
        expect(completions).toStrictEqual(ingestOrder.slice(0, completions.length));
        expect(e.getSnapshot().queue).toHaveLength(0);
        e.dispose();
      }),
      { numRuns: 200 },
    );
    expect(returns).toBeGreaterThan(0);
  });
});
