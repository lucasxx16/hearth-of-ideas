import { describe, expect, it } from 'vitest';
import { drawPlatforms } from '../../src/components/rooftop/draw-world';
import { FishMotion } from '../../src/components/rooftop/draw-fish';
import { NO_INPUT, PHYS, STEP, newBody, stepBody, type Platform } from '../../src/rooftop/physics';
import { MEADOW_LOOP, World } from '../../src/rooftop/route';
import { RooftopSession, type FishLook } from '../../src/rooftop/session';

const plank: Platform = { id: 5, order: 5, x: 40, y: 100, w: 42, kind: 'plank', bornAt: 0, meadow: { kind: 'root', side: 1 } };

describe('rooftop visible contact', () => {
  it('does not land beyond either visible edge and still permits a coyote jump', () => {
    for (const x of [plank.x - 1, plank.x + plank.w]) {
      const b = newBody(x, 99, null);
      b.vy = 200;
      expect(stepBody(b, NO_INPUT, [plank]).landed).toBeNull();
      expect(b.y).toBeGreaterThan(plank.y);
    }
    const b = newBody(plank.x + plank.w - .1, plank.y, plank.id);
    b.vx = PHYS.RUN;
    stepBody(b, { ...NO_INPUT, right: true }, [plank]);
    expect(b.ground).toBeNull();
    expect(b.y).toBeGreaterThan(plank.y);
    expect(stepBody(b, { ...NO_INPUT, jump: true, jumpPressed: true }, [plank]).jumped).toBe(true);
  });

  it('does not land on a return platform before its visual reveal', () => {
    const s = new RooftopSession('windmeadow');
    s.phase = 'splice';
    s.world.platforms = [{ ...plank, bornAt: STEP * 3 }];
    Object.assign(s.body, newBody(60, 99, null), { vy: 200 });
    s.step(NO_INPUT);
    expect(s.body.ground).toBeNull();
    s.step(NO_INPUT);
    Object.assign(s.body, newBody(60, 99, null), { vy: 200 });
    s.step(NO_INPUT);
    expect(s.body.ground).toBe(plank.id);
    expect(s.body.y).toBe(plank.y);
  });

  it('draws the root top in front of the long cliff and behind no ghost', () => {
    const shelf: Platform = { ...plank, id: 7, y: 65, w: 75, kind: 'ridge', meadow: { kind: 'shelf', side: -1 } };
    const w = new World(MEADOW_LOOP);
    w.platforms = [plank, shelf];
    w.ghosts = [{ p: { ...shelf, id: 8, y: 60 }, removedAt: .8, broken: false }];
    const atContact: string[] = [];
    const c = { fillStyle: '', globalAlpha: 1, fillRect(this: { fillStyle: string }, x: number, y: number, width: number, height: number) {
      if (x <= 55 && 55 < x + width && y <= 100 && 100 < y + height) atContact.push(this.fillStyle);
    } } as unknown as CanvasRenderingContext2D;
    drawPlatforms(c, w, { x: 0, y: 0 }, 1, false, 'windmeadow');
    expect(atContact.length).toBeGreaterThan(1);
    expect(atContact.at(-1)).toBe('#d4bd80');
  });

  it('eases the pose from flight into a landing while a shoe stays planted within the lip', () => {
    const motion = new FishMotion();
    const base: FishLook = { anim: 'rise', facing: -1, grounded: false, vy: -280, runPhase: 0, rot: 0, squash: 1, clipY: null, dizzy: false, blink: false };
    const rise = motion.sample(base, 1, 1 / 60);
    const fall = motion.sample({ ...base, anim: 'fall', vy: 250 }, 1.02, 1 / 60);
    expect(Math.abs(fall.nearHand[1] - rise.nearHand[1])).toBeLessThan(6);
    const land = motion.sample({ ...base, anim: 'run', grounded: true, landing: 1, support: { left: -.2, right: 45 } }, 1.04, 1 / 60);
    expect(Math.max(land.nearFoot[1], land.farFoot[1])).toBe(0);
    for (const foot of [land.nearFoot, land.farFoot]) expect(-foot[0]).toBeGreaterThanOrEqual(-.2);
  });
});

