// Ascending rooftop geometry and the event-triggered route home.
import type { Platform, PlatformKind } from './physics';

/** 相对上一块平台：dx 为上一块右缘到本块左缘的水平间隙（可为负，表示叠在上一块上方），dy 为顶面高度差（负数更高）。 */
export interface RouteStep {
  /** Difference between adjacent platform center positions. */
  dx: number;
  dy: number;
  w: number;
  kind: PlatformKind;
  trap?: Platform['trap'];
  meadow?: Platform['meadow'];
}

// One continuously ascending switchback. Repeat at the next height band.
export const LOOP: readonly RouteStep[] = [
  { dx:  74, dy: -32, w: 60, kind: 'ridge' },
  { dx:  62, dy: -40, w: 48, kind: 'plank' },
  { dx:  56, dy: -42, w: 55, kind: 'tower', trap: { x: 43, width: 9 } },
  { dx: -57, dy: -38, w: 51, kind: 'ridge' },
  { dx: -63, dy: -42, w: 56, kind: 'plank' },
  { dx: -60, dy: -40, w: 53, kind: 'tower', trap: { x: 3, width: 9 } },
  { dx: -48, dy: -38, w: 50, kind: 'ridge' },
  { dx:  51, dy: -41, w: 56, kind: 'plank' },
  { dx:  51, dy: -39, w: 58, kind: 'ridge' },
  { dx: -66, dy: -41, w: 68, kind: 'tower' },
];

// Windmeadow: broad arrival shelf, narrow roots, a bridge over the cleft,
// then a shorter root-to-ledge zigzag. The loop returns to its initial x.
export const MEADOW_LOOP: readonly RouteStep[] = [
  { dx: 69, dy: -31, w: 72, kind: 'ridge', meadow: { kind: 'shelf', side: -1 } },
  { dx: 62, dy: -37, w: 43, kind: 'plank', meadow: { kind: 'root', side: 1 } },
  { dx: 56, dy: -43, w: 61, kind: 'tower', trap: { x: 48, width: 9 }, meadow: { kind: 'shelf', side: 1 } },
  { dx: -57, dy: -35, w: 77, kind: 'plank', meadow: { kind: 'bridge', side: 1, waterfall: true } },
  { dx: -65, dy: -42, w: 45, kind: 'plank', meadow: { kind: 'root', side: -1 } },
  { dx: -59, dy: -44, w: 64, kind: 'tower', trap: { x: 3, width: 9 }, meadow: { kind: 'shelf', side: -1 } },
  { dx: -49, dy: -32, w: 42, kind: 'plank', meadow: { kind: 'root', side: -1 } },
  { dx: 53, dy: -38, w: 64, kind: 'plank', meadow: { kind: 'bridge', side: -1 } },
  { dx: 52, dy: -43, w: 49, kind: 'plank', meadow: { kind: 'root', side: 1 } },
  { dx: -62, dy: -48, w: 76, kind: 'tower', meadow: { kind: 'shelf', side: -1 } },
];

// The request's terminal event builds a short final ascent ending at the home stack.
export const HOME_ROUTE: readonly RouteStep[] = [
  { dx: 55, dy: -29, w: 46, kind: 'plank' },
  { dx: 52, dy: -36, w: 50, kind: 'plank' },
  { dx: 56, dy: -36, w: 84, kind: 'home_ridge' },
  { dx: 44, dy: -24, w: 24, kind: 'home_chimney' },
];

/** 自家屋脊与烟囱：出发时她从这里冒出来 */
export const HOME_START = {
  ridge: { x: -40, y: 0, w: 100 },
  chimney: { x: -8, y: -18, w: 16 },
} as const;

/** 中断返程：自家烟囱口在她正下方这么深的地方 */
export const FALL_DEPTH = 236;

export class World {
  /** 可站立的平台，按 order 升序 */
  platforms: Platform[] = [];
  /** 被撤掉或砸碎的平台，渲染层做下沉 / 碎裂动画 */
  ghosts: { p: Platform; removedAt: number; broken: boolean }[] = [];
  /** 只作装饰、不参与碰撞的自家房子（中断返程时放在她正下方） */
  homeBelow: { ridge: Platform; chimney: Platform } | null = null;
  spliced = false;
  private loopIndex = 0;
  private seq = 0;
  private cursor: { center: number; y: number };

  constructor(private readonly loop: readonly RouteStep[] = LOOP) {
    const ridge = this.make(HOME_START.ridge.x, HOME_START.ridge.y, HOME_START.ridge.w, 'home_ridge', 0);
    const chimney = this.make(HOME_START.chimney.x, HOME_START.chimney.y, HOME_START.chimney.w, 'home_chimney', 0);
    // 她从烟囱口冒出来，先踩烟囱口，再落到屋脊上
    chimney.order = 0;
    ridge.order = 1;
    this.platforms = [chimney, ridge];
    this.cursor = { center: ridge.x + ridge.w / 2, y: ridge.y };
  }

  get startChimney(): Platform {
    return this.platforms.find((p) => p.kind === 'home_chimney') as Platform;
  }

  private make(x: number, y: number, w: number, kind: PlatformKind, bornAt: number): Platform {
    const id = this.seq;
    this.seq += 1;
    return { id, order: id, x, y, w, kind, bornAt };
  }

  byId(id: number | null): Platform | undefined {
    if (id === null) return undefined;
    return this.platforms.find((p) => p.id === id);
  }

  /** 路线上 order 比它大的下一块 */
  next(p: Platform): Platform | undefined {
    let best: Platform | undefined;
    for (const q of this.platforms) if (q.order > p.order && (!best || q.order < best.order)) best = q;
    return best;
  }

  private appendStep(step: RouteStep, t: number, goal = false): Platform {
    const center = this.cursor.center + step.dx;
    const x = center - step.w / 2;
    const y = this.cursor.y + step.dy;
    const p = this.make(x, y, step.w, step.kind, t);
    p.order = (this.platforms[this.platforms.length - 1]?.order ?? -1) + 1;
    if (goal) p.goal = true;
    if (step.trap) p.trap = step.trap;
    if (step.meadow) p.meadow = step.meadow;
    this.platforms.push(p);
    this.cursor = { center, y };
    return p;
  }

  /** 保证前方至少 ahead 像素都有路线（回家路线接上之后不再生成）。 */
  ensureAhead(y: number, t: number, ahead = 310): void {
    while (!this.spliced && this.cursor.y > y - ahead) {
      const step = this.loop[this.loopIndex % this.loop.length] as RouteStep;
      this.loopIndex += 1;
      this.appendStep(step, t);
    }
  }

  /** 丢掉身后很远的平台（keep 中的保留，例如复位点）。 */
  prune(y: number, keep: ReadonlySet<number>, behind = 370): void {
    this.platforms = this.platforms.filter((p) => p.y <= y + behind || keep.has(p.id));
    this.ghosts = this.ghosts.filter((g) => g.p.y <= y + behind);
  }

  /** 把 from 之后的路线换成回家路线，返回终点（自家烟囱口）。 */
  spliceHome(from: Platform, t: number): Platform {
    for (const p of this.platforms) if (p.order > from.order) this.ghosts.push({ p, removedAt: t, broken: false });
    this.platforms = this.platforms.filter((p) => p.order <= from.order);
    this.cursor = { center: from.x + from.w / 2, y: from.y };
    this.spliced = true;
    let goal: Platform | null = null;
    HOME_ROUTE.forEach((step, i) => {
      const born = t + 0.12 * i;
      const p = this.appendStep(step, born, i === HOME_ROUTE.length - 1);
      if (p.goal) goal = p;
    });
    return goal as unknown as Platform;
  }

  /** 🗿 砸碎平台：不再可站立。 */
  breakPlatform(id: number, t: number): void {
    const p = this.byId(id);
    if (!p) return;
    this.ghosts.push({ p, removedAt: t, broken: true });
    this.platforms = this.platforms.filter((q) => q.id !== id);
  }

  /** 中断返程：把自家房子放在 (cx, topY) 正下方，烟囱口中心对准 cx。 */
  placeHomeBelow(cx: number, topY: number, t: number): Platform {
    const chimney = this.make(cx - 8, topY, 16, 'home_chimney', t);
    chimney.goal = true;
    const ridge = this.make(cx - 70, topY + 18, 104, 'home_ridge', t);
    this.homeBelow = { ridge, chimney };
    return chimney;
  }
}

/** 一段固定路线从起点展开成平台（校验与测试用）。 */
export function layoutSteps(start: { center: number; y: number }, steps: readonly RouteStep[], firstId = 1000): Platform[] {
  let cursor = start;
  return steps.map((s, i) => {
    const center = cursor.center + s.dx;
    const x = center - s.w / 2;
    const y = cursor.y + s.dy;
    cursor = { center, y };
    return { id: firstId + i, order: firstId + i, x, y, w: s.w, kind: s.kind, bornAt: 0, ...(s.trap ? { trap: s.trap } : {}), ...(s.meadow ? { meadow: s.meadow } : {}) };
  });
}
