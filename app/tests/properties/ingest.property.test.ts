import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HearthEngine } from '../../src/engine/engine';
import { buildLog } from '../../src/engine/event-log';
import type { AgentEvent, DataSource, PomodoroMode } from '../../src/engine/types';
import { arbAgentEvent, arbDataSource } from '../arbitraries/events';
import { createHarness } from '../fakes/fakes';

interface Item {
  id: number;
  event: AgentEvent;
  source: DataSource;
}

function feed(e: HearthEngine, items: readonly Item[]): void {
  for (const it of items) e.sink.ingestParsed({ ...it.event, event_id: `ev-${it.id}` }, it.source);
}

function observable(e: HearthEngine): unknown {
  const s = e.getSnapshot();
  return JSON.parse(
    JSON.stringify({
      archive: s.archive,
      pending: s.pending.map((p) => p.eventId),
      queue: s.queue.map((q) => q.eventId),
      log: buildLog(s.archive, s.systemLog).map((l) => [l.kind, l.seq, l.receivedAt]),
    }),
  );
}

describe('Event_Ingest', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 5: 接收幂等
  it('Property 5: 接收幂等（Validates: Requirements 6.11, 7.14, 8.2, 8.3, 17.8）', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ id: fc.integer({ min: 0, max: 6 }), event: arbAgentEvent, source: arbDataSource }), {
          maxLength: 20,
          size: 'max',
        }),
        fc.constantFrom<PomodoroMode>('focus', 'idle', 'short_break'),
        fc.boolean(),
        fc.boolean(),
        (items, pomodoro, quiet, refreshBetween) => {
          const once = createHarness();
          const a = once.create();
          a.setPomodoroMode(pomodoro);
          a.setFocusQuiet(quiet);
          feed(a, items);

          const twice = createHarness();
          let b = twice.create();
          b.setPomodoroMode(pomodoro);
          b.setFocusQuiet(quiet);
          feed(b, items);
          if (refreshBetween) b = twice.refresh(b);
          feed(b, items);

          expect(observable(b)).toStrictEqual(observable(a));
          // 每个 event_id 的记录都是首次接收时写入的那一条
          for (const r of b.getSnapshot().archive) {
            const first = items.find((it) => `ev-${it.id}` === r.event.event_id);
            expect(first).toBeDefined();
            expect(r.event.type).toBe(first?.event.type);
            expect(r.dataSource).toBe(first?.source);
          }
          a.dispose();
          b.dispose();
        },
      ),
    );
  });
});
