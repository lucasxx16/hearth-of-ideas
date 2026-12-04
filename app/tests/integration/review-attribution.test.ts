import { describe, expect, it } from 'vitest';
import { archiveCycleAsset, finishBedCycle, startBedCycle } from '../../src/engine/characters/archive-cycle';
import type { HearthEngine } from '../../src/engine/engine';
import { createHarness, flushPromises } from '../fakes/fakes';

const ts = '2026-11-19T20:30:00Z';
function wire(id: string, type: string, attempt?: string, provider = 'anthropic', simulated?: boolean) {
  return {
    event_id: id, type, timestamp: ts,
    artifact: { run_id: 'r', candidate_id: 'c', title: 'source', summary: 'source',
      source_url: 'https://example.com/source', verdict: 'pending', verdict_reason: '', timestamp: ts, is_replay: false },
    ...(attempt ? { review_provenance: { attempt_id: attempt, provider, model: 'claude-fixture', simulated } } : {}),
  };
}
function observe(e: HearthEngine) {
  const results = new Map<string, string[]>();
  e.subscribe(() => {
    const c = e.getSnapshot().current;
    if (c) results.set(c.eventId, c.script.steps.map((s) => s.pose.state));
  });
  return results;
}

describe('review attribution via LIVE and REPLAY ingress', () => {
  it('correlates current attempt, suppresses stale repeats and keeps all penguin outcomes', () => {
    const h = createHarness(), e = h.create(), r = observe(e);
    e.setConnectionMode('LIVE');
    const live = h.eventSources[0]!;
    live.open();
    for (const v of [
      wire('unknown', 'review.rejected'), wire('a-start', 'review.started', 'a'),
      wire('b-start', 'review.started', 'b'), wire('a-old-start', 'review.started', 'a'),
      wire('a-stale', 'review.accepted', 'a'), wire('b-final', 'review.accepted', 'b'),
      wire('b-duplicate-new-id', 'review.accepted', 'b'),
      wire('other-start', 'review.started', 'c', 'openai'), wire('other-final', 'review.rejected', 'c', 'openai'),
      wire('simulated-live', 'review.started', 'sim', 'anthropic', true),
    ]) live.dispatch('message', JSON.stringify(v));
    h.time.advance(25_000);
    expect(r.get('unknown')).toContain('penguin.toss_burn');
    expect(r.get('other-final')).toContain('penguin.toss_burn');
    expect([...r].filter(([,s]) => s.some((v) => v.startsWith('claude.'))).map(([id]) => id)).toEqual(['a-start','b-start','b-final']);
    expect(e.getSnapshot().archive).toHaveLength(10);
  });

  it('does not borrow matching provenance from a different source or invent it for a historical event', async () => {
    const h = createHarness(), e = h.create(), r = observe(e);
    e.setConnectionMode('LIVE');
    const live = h.eventSources[0]!;
    live.open();
    live.dispatch('message', JSON.stringify(wire('a-start', 'review.started', 'a')));
    h.time.advance(4_000);
    const events = [wire('replay-orphan', 'review.accepted', 'a'), wire('known-start', 'review.started', 'keep'),
      wire('known-end', 'review.accepted', 'keep')].map((v) => ({ ...v, artifact: { ...v.artifact, is_replay: true } }));
    h.setSnapshot(JSON.stringify(events));
    e.setConnectionMode('REPLAY');
    await flushPromises();
    e.playDataset();
    await flushPromises();
    h.time.advance(15_000);
    expect(r.get('replay-orphan')).toContain('penguin.approve_shelve');
    expect(r.get('replay-orphan')).not.toContain('claude.opinion');
    expect(r.get('known-end')).toContain('claude.opinion');
  });

  it('provides an explicitly simulated TEST sample', () => {
    const h = createHarness(), e = h.create(), r = observe(e);
    e.setConnectionMode('TEST');
    e.setTestScenario('all_samples');
    e.playDataset();
    h.time.advance(100_000);
    expect([...r.values()]).toContainEqual(expect.arrayContaining(['claude.think']));
    expect(e.getSnapshot().archive.some((x) => x.dataSource === 'test' && x.event.review_provenance?.simulated && x.event.artifact?.title.includes('TEST'))).toBe(true);
  });

  it('locks a single bed transaction per play and rejects stale completion / unverified asset metadata', () => {
    const first = startBedCycle({ active: null, serial: 0 });
    expect(startBedCycle(first)).toBe(first);
    const next = startBedCycle(finishBedCycle(first, 1));
    expect(finishBedCycle(next, 1)).toBe(next);
    expect(archiveCycleAsset({ version: 1, frameCount: 48, fps: 12, x: 530, y: 300, plate: 'archive-static-basket' })).not.toBeNull();
    expect(archiveCycleAsset({ version: 1, frameCount: 48, fps: 12, x: 530, y: 300, plate: 'baked-basket' })).toBeNull();
  });
});

