import { describe, expect, it } from 'vitest';
import { parseAgentEvent } from '../../src/engine/contract/parser';
import { printAgentEvent } from '../../src/engine/contract/printer';
import { buildRooftopScenario } from '../../src/engine/test-data/rooftop';
import { chooseRooftopTheme, sceneryPlatforms } from '../../src/rooftop/scenery';
import { createHarness } from '../fakes/fakes';

describe('rooftop scenery eligibility', () => {
  it('uses the known selected platforms and tolerates unknown/invalid decoration', () => {
    expect(sceneryPlatforms([' REDDIT ', 'X', 'Twitter', 'GitHub', null, ['reddit'], 'elsewhere'])).toEqual(['github','reddit','x']);
    expect(chooseRooftopTheme(null, 1)).toBe('hearth-night');
    expect(chooseRooftopTheme(['x.com'], 3)).toBe('hearth-night');
    expect(chooseRooftopTheme(['GitHub', 'others'], 3)).toBe('rainworks');
    expect(chooseRooftopTheme(['reddit'], 1)).toBe('windmeadow');
    expect(chooseRooftopTheme(['Twitter'], 1)).toBe('eden-orbit');
  });

  it('chooses only eligible scenes and admits every member of a multi-platform pool', () => {
    expect([1, 2, 3, 4].map(id => chooseRooftopTheme(['x','reddit','github','github'], id))).toEqual(['rainworks','windmeadow','eden-orbit','rainworks']);
    expect([1, 2].map(id => chooseRooftopTheme(['reddit','x'], id))).toEqual(['windmeadow','eden-orbit']);
  });

  it('round trips optional start metadata, ignoring terminal metadata', () => {
    const built = buildRooftopScenario('rooftop_return', 'theme', 0, ['x','reddit']);
    const start = parseAgentEvent(built.events[0]);
    expect(start.ok).toBe(true);
    if (!start.ok) throw new Error('start must parse');
    expect(start.event.research_platforms).toEqual(['reddit','x']);
    expect(parseAgentEvent(printAgentEvent(start.event))).toEqual(start);
    const end = parseAgentEvent({ ...built.events[2], research_platforms:['github'] });
    expect(end.ok && end.event.research_platforms).toBeUndefined();
  });

  it('does not retheme a trip when focus toggles or when a terminal article comes from elsewhere', () => {
    const h = createHarness();
    const e = h.create();
    e.setConnectionMode('TEST');
    const built = buildRooftopScenario('rooftop_return', 'theme', 0, ['reddit']);
    expect(e.sink.ingestRaw(built.events[0], 'test').kind).toBe('stored');
    h.time.advance(2300);
    expect(e.getSnapshot().excursion?.theme).toBe('windmeadow');
    e.setPomodoroMode('focus');
    expect(e.getSnapshot().excursion?.theme).toBe('windmeadow');
    e.setPomodoroMode('idle');
    const end = built.events[2]!;
    const terminalFromGithub = { ...end, artifact: { ...end['artifact'] as object, source_url:'https://github.com/example/repo' }, research_platforms:['github']};
    e.sink.ingestRaw(terminalFromGithub, 'test');
    h.time.advance(1000);
    expect(e.getSnapshot().excursion).toMatchObject({ phase:'homing', theme:'windmeadow', source:'test' });
  });
});
