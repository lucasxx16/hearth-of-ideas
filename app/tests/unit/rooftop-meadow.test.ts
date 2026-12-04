
import { describe, expect, it } from 'vitest';
import { traverse } from '../../src/rooftop/autopilot';
import { PHYS, newBody } from '../../src/rooftop/physics';
import { HOME_ROUTE, LOOP, MEADOW_LOOP, World, layoutSteps } from '../../src/rooftop/route';
import { RooftopSession, emptyKeys } from '../../src/rooftop/session';

const FRAME = 1 / 60;

describe('Reddit ascent terrain', () => {
  it('changes playable widths and elevations only for Windmeadow, not just the sprites', () => {
    const meadow = new RooftopSession('windmeadow');
    const rain = new RooftopSession('rainworks');
    expect(new RooftopSession('eden-orbit').world.platforms).toEqual(rain.world.platforms);
    expect(new RooftopSession().world.platforms).toEqual(rain.world.platforms);
    expect(meadow.world.platforms.map(p => [p.w,p.y])).not.toEqual(rain.world.platforms.map(p => [p.w,p.y]));
    expect(meadow.world.platforms.slice(2).map(p => p.meadow?.kind)).toEqual(
      expect.arrayContaining(['shelf', 'bridge', 'root']),
    );
    expect(meadow.world.platforms.filter(p => p.meadow?.waterfall)).toHaveLength(1);
    expect(MEADOW_LOOP.reduce((a,s) => a + s.dx, 0)).toBe(0);
    expect(MEADOW_LOOP.map(s=>s.w)).not.toEqual(LOOP.map(s=>s.w));
    expect(MEADOW_LOOP.every(s => s.dy < 0)).toBe(true);
  });

  it('runs two entire climbs and connects each new shelf, root and bridge to the unchanged chimney route', () => {
    const world = new World(MEADOW_LOOP);
    world.ensureAhead(2 * MEADOW_LOOP.reduce((a,s) => a + s.dy, 0), 0, 0);
    const chimney = world.startChimney;
    expect(traverse(world.platforms, newBody(chimney.x+chimney.w/2, chimney.y, chimney.id), 30).ok).toBe(true);
    for (const from of world.platforms.slice(2)) {
      for (const [offset,vx] of [[4, PHYS.RUN],[from.w / 2, 0],[from.w - 2,60]] as const) {
        if (from.trap && offset >= from.trap.x - PHYS.EDGE && offset <= from.trap.x + from.trap.width + PHYS.EDGE) continue;
        const start = newBody(from.x + offset, from.y, from.id);
        start.vx = vx;
        const route = layoutSteps({center: from.x + from.w/2, y: from.y}, HOME_ROUTE, 5000);
        expect(traverse([from,...route], start, 20).ok, from.meadow?.kind + ' at ' + from.y).toBe(true);
      }
    }
  });

  it('climbs continuously, then returns exactly once along both actual session paths', () => {
    for (const mode of ['normal', 'interrupted'] as const) {
      const s = new RooftopSession('windmeadow');
      let arrives = 0;
      s.onArrived = () => { arrives++; };
      for (let f=0; f < 840; f++) {
        s.update(FRAME, emptyKeys());
        expect(s.events.find(e=>e.kind==='respawn')).toBeUndefined();
        s.events.length = 0;
      }
      expect(s.body.y).toBeLessThan(-400);
      s.beginHoming(mode);
      for(let f=0; f<1050 && !s.done; f++) {
        s.update(FRAME, emptyKeys());
        s.events.length = 0;
      }
      expect(s.done,mode).toBe(true);
      expect(s.goal?.kind).toBe('home_chimney');
      expect(arrives).toBe(1);
    }
  });
});
