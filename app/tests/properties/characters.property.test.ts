import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { eventSteps, scriptFor } from '../../src/engine/characters/scripts';
import type { HearthEngine } from '../../src/engine/engine';
import type { AgentEvent, ArchiveRecord, EventType, PomodoroMode, ResearchArtifact } from '../../src/engine/types';
import { arbArtifact, arbEventType } from '../arbitraries/events';
import { createHarness } from '../fakes/fakes';

function record(type: EventType, artifact?: ResearchArtifact): ArchiveRecord {
  const event: AgentEvent = { event_id: `x-${type}`, type, timestamp: '2026-11-20T09:00:00Z' };
  if (artifact) event.artifact = artifact;
  return { seq: 0, receivedAt: 0, dataSource: 'test', event };
}

const HONEST: EventType[] = ['research.empty', 'research.blocked', 'research.unknown', 'review.blocked', 'compliance.unknown'];

describe('Character_State_Machine', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 15: 诚实状态区分
  it('Property 15: 诚实状态区分（Validates: Requirements 12.5–12.7, 12.12, 12.13, 12.15, 13.8）', () => {
    const forbidden = [
      ...eventSteps(scriptFor(record('research.failed'), { withIntro: false })),
      ...eventSteps(scriptFor(record('review.rejected'), { withIntro: false })),
    ];
    const forbiddenStates = new Set(forbidden.map((s) => s.pose.state));
    const forbiddenBubbles = new Set(forbidden.map((s) => s.pose.bubbleKey).filter(Boolean));
    fc.assert(
      fc.property(fc.constantFrom(...HONEST), fc.option(arbArtifact, { nil: undefined }), fc.boolean(), (type, artifact, withIntro) => {
        const script = scriptFor(record(type, artifact), { withIntro });
        const steps = eventSteps(script);
        expect(steps.length).toBeGreaterThan(0);
        expect(steps.some((s) => s.pose.bubbleKey)).toBe(true);
        for (const s of steps) {
          expect(forbiddenStates.has(s.pose.state)).toBe(false);
          if (s.pose.bubbleKey) expect(forbiddenBubbles.has(s.pose.bubbleKey)).toBe(false);
        }
        expect(script.burn).toBe(false);
        expect(script.effects.some((e) => e.vfx === 'burn')).toBe(false);
      }),
    );
    // 三种 compliance.* 的小恶魔动作标识与气泡两两不同
    const imp = (['compliance.warning', 'compliance.clear', 'compliance.unknown'] as const).map((t) => {
      const st = eventSteps(scriptFor(record(t), { withIntro: false })).find((s) => s.character === 'imp');
      return { state: st?.pose.state, bubble: st?.pose.bubbleKey };
    });
    expect(new Set(imp.map((i) => i.state)).size).toBe(3);
    expect(new Set(imp.map((i) => i.bubble)).size).toBe(3);
  });

  // Feature: hearth-of-ideas-web-prototype, Property 16: 焚烧仅限拒稿且不改档案
  it('Property 16: 焚烧仅限拒稿且不改档案（Validates: Requirements 8.5, 8.7, 12.9–12.11, 12.15）', () => {
    fc.assert(
      fc.property(arbEventType, fc.option(arbArtifact, { nil: undefined }), fc.boolean(), (type, artifact, withIntro) => {
        const script = scriptFor(record(type, artifact), { withIntro });
        expect(script.burn).toBe(type === 'review.rejected');
        expect(script.effects.some((e) => e.vfx === 'burn')).toBe(type === 'review.rejected');
      }),
    );

    type Op =
      | { k: 'ingest'; id: number; type: EventType; artifact: ResearchArtifact }
      | { k: 'advance'; ms: number }
      | { k: 'pomodoro'; m: PomodoroMode }
      | { k: 'refresh' };
    const arbOp: fc.Arbitrary<Op> = fc.oneof(
      {
        weight: 3,
        arbitrary: fc.record({
          k: fc.constant('ingest' as const),
          id: fc.integer({ min: 0, max: 5 }),
          type: fc.constantFrom<EventType>('review.rejected', 'review.accepted', 'research.completed'),
          artifact: arbArtifact,
        }),
      },
      { weight: 4, arbitrary: fc.record({ k: fc.constant('advance' as const), ms: fc.integer({ min: 0, max: 5000 }) }) },
      { weight: 1, arbitrary: fc.record({ k: fc.constant('pomodoro' as const), m: fc.constantFrom<PomodoroMode>('focus', 'idle') }) },
      { weight: 1, arbitrary: fc.constant({ k: 'refresh' as const }) },
    );
    fc.assert(
      fc.property(fc.array(arbOp, { minLength: 5, maxLength: 40, size: 'max' }), (ops) => {
        const h = createHarness();
        let e: HearthEngine = h.create();
        e.setConnectionMode('TEST');
        const firstSeen = new Map<string, string>();
        let lastLength = 0;
        const check = () => {
          const archive = e.getSnapshot().archive;
          expect(archive.length).toBeGreaterThanOrEqual(lastLength);
          lastLength = archive.length;
          for (const r of archive) {
            const json = JSON.stringify(r);
            const seen = firstSeen.get(r.event.event_id);
            if (seen === undefined) firstSeen.set(r.event.event_id, json);
            else expect(json).toBe(seen);
          }
          expect(archive.length).toBe(firstSeen.size);
        };
        for (const op of ops) {
          if (op.k === 'ingest') {
            e.sink.ingestParsed(
              {
                event_id: `ev-${op.id}`,
                type: op.type,
                timestamp: '2026-11-20T09:00:00Z',
                artifact: { ...op.artifact, verdict: op.type === 'review.rejected' ? 'rejected' : op.artifact.verdict },
              },
              'test',
            );
          } else if (op.k === 'advance') h.time.advance(op.ms);
          else if (op.k === 'pomodoro') e.setPomodoroMode(op.m);
          else {
            e = h.refresh(e);
            e.setConnectionMode('TEST');
          }
          check();
        }
        // 拒稿记录仍保留全部字段
        for (const r of e.getSnapshot().archive) {
          if (r.event.type === 'review.rejected') {
            expect(r.event.artifact?.verdict).toBe('rejected');
            expect(typeof r.event.artifact?.verdict_reason).toBe('string');
            expect(typeof r.event.artifact?.title).toBe('string');
          }
        }
        e.dispose();
      }),
    );
  });
});
