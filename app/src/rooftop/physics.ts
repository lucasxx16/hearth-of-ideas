// 屋顶跑酷物理（rooftop-run-chimney-return Requirement 3）。纯函数、确定性、不碰 DOM。
// 坐标：画布像素，y 向下；Body.x/y 是脚底中点。手感参考 Poteto《Rooftop Reset》的机制
// （土狼时间、跳跃缓冲、截断跳、冲刺期间无重力、单向平台），数值按本项目画布与角色尺寸重新调过。

export type PlatformKind = 'home_chimney' | 'home_ridge' | 'ridge' | 'chimney' | 'plank' | 'tower';

export interface MeadowFeature {
  kind: 'shelf' | 'root' | 'bridge';
  side: -1 | 1;
  waterfall?: true;
}

export interface Platform {
  /** Windmeadow terrain dressing shares the platform's collision top and width. */
  meadow?: MeadowFeature;
  /** 唯一编号 */
  id: number;
  /** 路线顺序：自动跑总是去 order 更大的下一块 */
  order: number;
  x: number;
  /** 顶面 */
  y: number;
  w: number;
  kind: PlatformKind;
  /** 出现时刻（会话秒），渲染层用来做"接上回家路线"的升起动画 */
  bornAt: number;
  /** 回家路线的终点（自家烟囱口） */
  goal?: boolean;
  /** Visible 8 px hazard, x is relative to the platform's left edge. */
  trap?: { x: number; width: number };
}

/** The visible top and the solid plane start on the same tick. */
export function platformReady(p: Platform, time: number): boolean {
  return p.bornAt <= time;
}

export function overPlatform(p: Platform, x: number): boolean {
  return x >= p.x && x < p.x + p.w;
}

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 脚下的平台 id；null 表示在空中 */
  ground: number | null;
  facing: 1 | -1;
  coyote: number;
  buffer: number;
  dashT: number;
  dashReady: boolean;
  /** 当前这一跳仍按住（松开时截断） */
  jumpHeld: boolean;
  /** 落地压扁计时 */
  landT: number;
  /** 本次落地前的下落速度（渲染层决定尘土大小） */
  lastImpact: number;
}

export interface Input {
  left: boolean;
  right: boolean;
  /** 跳跃键是否按住 */
  jump: boolean;
  /** 本步新按下跳跃 */
  jumpPressed: boolean;
  /** 本步新按下冲刺 */
  dashPressed: boolean;
  down: boolean;
}

export const NO_INPUT: Input = Object.freeze({
  left: false,
  right: false,
  jump: false,
  jumpPressed: false,
  dashPressed: false,
  down: false,
});

export const STEP = 1 / 120;

export const PHYS = {
  RUN: 128,
  ACC_GROUND: 1100,
  DEC_GROUND: 1400,
  ACC_AIR: 700,
  DEC_AIR: 420,
  JUMP_V: 300,
  G_UP: 780,
  G_DOWN: 1000,
  /** 顶点附近（|vy| 小于该值且按住跳）重力倍率：多停一瞬，好接冲刺 */
  APEX_BAND: 45,
  APEX_MUL: 0.6,
  CUT_MIN: 110,
  CUT: 0.5,
  MAX_FALL: 430,
  G_FAST: 1600,
  MAX_FAST: 540,
  COYOTE: 0.09,
  BUFFER: 0.13,
  DASH_T: 0.15,
  DASH_V: 320,
  DASH_END_V: 140,
  /** 脚底半宽：站在平台边缘外这么多像素仍算站着 */
  EDGE: 3,
  LAND_SQUASH_T: 0.12,
} as const;

export function newBody(x: number, y: number, ground: number | null): Body {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    ground,
    facing: 1,
    coyote: ground !== null ? PHYS.COYOTE : 0,
    buffer: 0,
    dashT: 0,
    dashReady: true,
    jumpHeld: false,
    landT: 0,
    lastImpact: 0,
  };
}

export function cloneBody(b: Body): Body {
  return { ...b };
}

export interface StepResult {
  jumped: boolean;
  dashed: boolean;
  /** 本步落到的平台 */
  landed: Platform | null;
  hitTrap: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 推进一个固定步长。platforms 只需包含附近可能接触的平台。 */
export function stepBody(b: Body, input: Input, platforms: readonly Platform[], dt: number = STEP, useTraps = true): StepResult {
  const res: StepResult = { jumped: false, dashed: false, landed: null, hitTrap: false };
  b.coyote = Math.max(0, b.coyote - dt);
  b.buffer = Math.max(0, b.buffer - dt);
  b.landT = Math.max(0, b.landT - dt);
  if (input.jumpPressed) b.buffer = PHYS.BUFFER;
  const axis = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  // 脚下还有没有平台
  if (b.ground !== null) {
    const pl = platforms.find((p) => p.id === b.ground);
    if (!pl || !overPlatform(pl, b.x)) {
      b.ground = null;
    } else {
      b.y = pl.y;
      b.coyote = PHYS.COYOTE;
    }
  }

  // 起跳（缓冲 + 土狼）
  if (b.buffer > 0 && (b.ground !== null || b.coyote > 0) && b.dashT <= 0) {
    b.vy = -PHYS.JUMP_V;
    b.ground = null;
    b.coyote = 0;
    b.buffer = 0;
    b.jumpHeld = true;
    res.jumped = true;
  }
  // 截断跳：松开时上升速度减半；过了顶点就不再截断
  if (b.jumpHeld && !input.jump) {
    if (b.vy < -PHYS.CUT_MIN) b.vy *= PHYS.CUT;
    b.jumpHeld = false;
  }
  if (b.vy >= 0) b.jumpHeld = false;

  // 冲刺：每次离地一次，期间不受重力
  if (input.dashPressed && b.dashReady && b.dashT <= 0) {
    if (axis !== 0) b.facing = axis > 0 ? 1 : -1;
    b.dashT = PHYS.DASH_T;
    b.dashReady = false;
    b.ground = null;
    b.coyote = 0;
    b.vy = 0;
    b.jumpHeld = false;
    res.dashed = true;
  }

  if (b.dashT > 0) {
    b.dashT = Math.max(0, b.dashT - dt);
    b.vx = b.facing * PHYS.DASH_V;
    b.vy = 0;
    if (b.dashT === 0) b.vx = b.facing * PHYS.DASH_END_V;
  } else {
    const target = axis * PHYS.RUN;
    const grounded = b.ground !== null;
    const accel = grounded ? (axis ? PHYS.ACC_GROUND : PHYS.DEC_GROUND) : axis ? PHYS.ACC_AIR : PHYS.DEC_AIR;
    b.vx += clamp(target - b.vx, -accel * dt, accel * dt);
    if (axis !== 0) b.facing = axis > 0 ? 1 : -1;
    if (!grounded) {
      let g: number = b.vy < 0 ? PHYS.G_UP : PHYS.G_DOWN;
      if (input.jump && Math.abs(b.vy) < PHYS.APEX_BAND) g *= PHYS.APEX_MUL;
      let maxFall: number = PHYS.MAX_FALL;
      if (input.down && b.vy >= 0) {
        g = PHYS.G_FAST;
        maxFall = PHYS.MAX_FAST;
      }
      b.vy = Math.min(maxFall, b.vy + g * dt);
    }
  }

  const prevY = b.y;
  b.x += b.vx * dt;
  const support = b.ground === null ? undefined : platforms.find((p) => p.id === b.ground);
  // Detach this same tick; coyote time still allows a jump off the edge.
  if (support && !overPlatform(support, b.x)) {
    b.ground = null;
    b.vy = PHYS.G_DOWN * dt;
  }
  if (b.ground === null) b.y += b.vy * dt;

  // 单向平台：只在下落时从上方穿过顶面才着陆；同一步穿过多块时取最高的
  if (b.ground === null && b.vy >= 0 && b.dashT <= 0) {
    let best: Platform | null = null;
    for (const p of platforms) {
      if (prevY > p.y + 0.001 || b.y < p.y) continue;
      if (!overPlatform(p, b.x)) continue;
      if (!best || p.y < best.y) best = p;
    }
    if (best) {
      b.lastImpact = b.vy;
      b.y = best.y;
      b.vy = 0;
      b.ground = best.id;
      b.dashReady = true;
      b.coyote = PHYS.COYOTE;
      b.jumpHeld = false;
      b.landT = PHYS.LAND_SQUASH_T;
      res.landed = best;
    }
  }
  // Feet can hit a thorn while landing, walking, or grazing its top.
  // Interpolate the vertical band against the swept movement to avoid
  // catching an airborne jump that clears it during this step.
  if (useTraps) {
    const prevX = b.x - b.vx * dt;
    res.hitTrap = platforms.some(({ trap, x, y }) => {
      if (!trap || b.vy < 0 || b.y > y + 1 || b.y < y - 8) return false;
      const ratio = prevY < y - 8 && b.y > prevY ? (y - 8 - prevY) / (b.y - prevY) : 0;
      const startX = prevX + (b.x - prevX) * ratio;
      return Math.max(startX, b.x) >= x + trap.x - PHYS.EDGE &&
        Math.min(startX, b.x) <= x + trap.x + trap.width + PHYS.EDGE;
    });
  }
  return res;
}
