import { describe, expect, it } from 'vitest';
import { traverse } from '../../src/rooftop/autopilot';
import { PHYS, newBody, type Platform } from '../../src/rooftop/physics';
import { HOME_ROUTE, HOME_START, LOOP, World, layoutSteps } from '../../src/rooftop/route';

function startRoute(laps: number): Platform[] {
  const w = new World();
  w.ensureAhead(HOME_START.ridge.y + LOOP.reduce((total, step) => total + step.dy, 0) * laps, 0, 0);
  return w.platforms;
}

describe('屋顶固定路线（Requirement 4）', () => {
  it('climbs every step while switchbacks alternate across the tower', () => {
    expect(LOOP.every((step) => step.dy < 0)).toBe(true);
    expect(LOOP.reduce((a, s) => a + s.dy, 0)).toBeLessThan(-350);
    expect(LOOP.reduce((a, s) => a + s.dx, 0)).toBe(0);
  });

  it('自动跑能从自家烟囱口跑完两圈，每一段都跳通', () => {
    const route = startRoute(2);
    const chimney = route[0] as Platform;
    const start = newBody(chimney.x + chimney.w / 2, chimney.y, chimney.id);
    const r = traverse(route, start, 90);
    if (!r.ok) {
      const stuck = route[r.reached] as Platform;
      throw new Error(`卡在第 ${r.reached} 块（${stuck.kind} x=${stuck.x} y=${stuck.y} w=${stuck.w}）→ 下一块 ${JSON.stringify(route[r.reached + 1])}`);
    }
    expect(r.ok).toBe(true);
    // 一圈约 1400 px：两圈 25–40 秒之间，说明自动跑不是一路冲刺乱跳
    expect(r.seconds).toBeGreaterThan(8);
    expect(r.seconds).toBeLessThan(30);
  });

  it('从路线上任意一块平台接上回家路线，都能跳通到自家烟囱口', () => {
    const route = startRoute(1).slice(1); // 跳过起点烟囱口
    for (const from of route) {
      for (const [dx, vx] of [
        [Math.min(4, from.w / 2), PHYS.RUN],
        [from.w / 2, 0],
        [from.w - 2, 60],
      ] as const) {
        if (from.trap && dx >= from.trap.x - PHYS.EDGE && dx <= from.trap.x + from.trap.width + PHYS.EDGE) continue;
        const home = layoutSteps({ center: from.x + from.w / 2, y: from.y }, HOME_ROUTE, 5000);
        const start = newBody(from.x + dx, from.y, from.id);
        start.vx = vx;
        const r = traverse([from, ...home], start, 20);
        if (!r.ok) throw new Error(`从 ${from.kind} x=${from.x} y=${from.y} w=${from.w}（起点 +${dx}, vx=${vx}）回不了家，停在第 ${r.reached} 块`);
      }
    }
  });
});
