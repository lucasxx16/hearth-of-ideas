// 自动跑（rooftop-run-chimney-return design R4）：落地时为"到下一块平台"求一个计划。
// 候选 = 起跳位置 × 按住时长 × 冲刺时机 × 空中刹车时机，按"越简单越优先"排序，
// 用与玩家完全相同的 stepBody 逐步模拟，第一个稳稳落到目标平台的被采用；执行时逐步回放同样的输入。
import { NO_INPUT, PHYS, STEP, cloneBody, stepBody, type Body, type Input, type Platform } from './physics';

export interface RouteView {
  readonly platforms: readonly Platform[];
  byId(id: number | null): Platform | undefined;
  next(p: Platform): Platform | undefined;
}

export interface Plan {
  target: number;
  dir: 1 | -1;
  /** 地面阶段：脚到达该 x 时起跳；null 表示已在空中或直接走下边缘 */
  takeoffX: number | null;
  /** 0 = 不起跳（走下边缘或空中不按）；Infinity = 一直按住 */
  holdT: number;
  dashAt: number | null;
  brakeAt: number | null;
  /** 先在地面停稳再原地起跳（正好站在烟囱口下方时用） */
  stand?: boolean;
}

interface Runner {
  plan: Plan;
  phase: 'ground' | 'air';
  /** 离地以来的秒数 */
  t: number;
  dashed: boolean;
}

function newRunner(plan: Plan, airborne: boolean): Runner {
  return { plan, phase: airborne ? 'air' : 'ground', t: 0, dashed: false };
}

/** 计划在当前这一步给出的输入（会推进 runner 的内部时钟）。 */
function runnerInput(r: Runner, b: Body): Input {
  const p = r.plan;
  const right = p.dir > 0;
  if (r.phase === 'ground') {
    if (b.ground === null) {
      // 在起跳点之前就走出了边缘：按空中阶段继续
      r.phase = 'air';
      r.t = 0;
    } else if (p.stand) {
      if (Math.abs(b.vx) > 4) return NO_INPUT;
      r.phase = 'air';
      r.t = STEP;
      return { left: !right, right, jump: true, jumpPressed: true, dashPressed: false, down: false };
    } else if (p.holdT > 0 && p.takeoffX !== null && p.dir * (b.x - p.takeoffX) >= 0) {
      r.phase = 'air';
      r.t = STEP;
      return { left: !right, right, jump: true, jumpPressed: true, dashPressed: false, down: false };
    } else {
      return { left: !right, right, jump: false, jumpPressed: false, dashPressed: false, down: false };
    }
  }
  const t = r.t;
  r.t += STEP;
  const dash = p.dashAt !== null && !r.dashed && t >= p.dashAt;
  if (dash) r.dashed = true;
  const braking = p.brakeAt !== null && t >= p.brakeAt;
  return {
    left: !braking && !right,
    right: !braking && right,
    jump: t < p.holdT,
    jumpPressed: false,
    dashPressed: dash,
    down: false,
  };
}

export type Outcome = 'success' | 'short' | 'over' | 'fail';

const MAX_SIM_T = 2.4;

/**
 * 用计划从 body 出发模拟，判断是否稳稳落到目标平台。
 * strict：宽平台只接受落在靠近一侧的 72% 以内（给下一跳留助跑，也不像"险险够到"）。
 */
export function simulatePlan(body: Body, plan: Plan, view: RouteView, strict = false): Outcome {
  const target = view.byId(plan.target);
  if (!target) return 'fail';
  const b = cloneBody(body);
  const r = newRunner(plan, body.ground === null);
  const solids = view.platforms;
  const floor = Math.max(target.y, body.y) + 90;
  const steps = Math.ceil(MAX_SIM_T / STEP);
  let crossX: number | null = null;
  for (let i = 0; i < steps; i += 1) {
    const inp = runnerInput(r, b);
    const prevY = b.y;
    const res = stepBody(b, inp, solids);
    if (crossX === null && prevY <= target.y && b.y >= target.y && b.vy > 0) crossX = b.x;
    if (res.hitTrap) return 'fail';
    if (r.phase === 'air' && res.landed) {
      const p = res.landed;
      if (p.id === target.id) {
        const margin = target.w <= 24 ? 1 : 2;
        let lo = target.x + margin;
        let hi = target.x + target.w - margin;
        if (strict && target.w >= 40) {
          if (plan.dir > 0) hi = target.x + target.w * 0.72;
          else lo = target.x + target.w * 0.28;
        }
        if (b.x >= lo && b.x <= hi) return 'success';
      }
      // 落在别处（或目标边缘）：按落点在目标中心的哪一侧判断跳短了还是跳过了。
      // 不能按路线顺序判断：烟囱叠在屋脊上时，跳过头也会落回下面那块屋脊。
      return (b.x - (target.x + target.w / 2)) * plan.dir < 0 ? 'short' : 'over';
    }
    if (b.y > floor) break;
  }
  if (crossX === null) return 'short';
  const near = plan.dir > 0 ? target.x : target.x + target.w;
  return (crossX - near) * plan.dir < 0 ? 'short' : 'over';
}

const HOLDS_GROUND = [Infinity, 0.2, 0.14, 0.09, 0.05];
const DASHES = [null, 0.06, 0.14, 0.22, 0.3, 0.38, 0.46];
const BRAKES = [null, 0.05, 0.12, 0.2, 0.28, 0.38];
const EDGE_BACKOFF = [2, 6, 12, 20, 30, 42, 56, 72];
const TARGET_LEAD = [-6, 0, 8, 16, 26, 38, 52];

function takeoffCandidates(body: Body, from: Platform, target: Platform, dir: 1 | -1): number[] {
  const edge = dir > 0 ? from.x + from.w : from.x;
  const near = dir > 0 ? target.x : target.x + target.w;
  const raw = [...EDGE_BACKOFF.map((d) => edge - dir * d), ...TARGET_LEAD.map((d) => near - dir * d)];
  const lo = from.x - 1;
  const hi = from.x + from.w + 1;
  const out: number[] = [];
  for (const v of raw) {
    const x = Math.round(v);
    if (x < lo || x > hi) continue;
    if (dir * (x - body.x) < 0) continue;
    if (!out.includes(x)) out.push(x);
  }
  if (out.length === 0) out.push(Math.round(body.x));
  return out;
}

/** 为 body 求一个到 target 的计划；找不到返回 null。先按严格落点求，求不到再放宽。 */
export function findPlan(body: Body, target: Platform, view: RouteView): Plan | null {
  return searchPlan(body, target, view, true) ?? searchPlan(body, target, view, false);
}

function searchPlan(body: Body, target: Platform, view: RouteView, strict: boolean): Plan | null {
  const dir: 1 | -1 = target.x + target.w / 2 >= body.x ? 1 : -1;
  const from = view.byId(body.ground);
  const sim = (plan: Plan) => simulatePlan(body, plan, view, strict);
  if (from) {
    const takeoffs = takeoffCandidates(body, from, target, dir);
    // 先试不冲刺的一切走法，再按冲刺时机由早到晚试；同一冲刺时机下，目标更低时先试直接走下边缘
    for (const dashAt of DASHES) {
      if (target.y > from.y) {
        for (const brakeAt of BRAKES) {
          const plan: Plan = { target: target.id, dir, takeoffX: null, holdT: 0, dashAt, brakeAt };
          const o = sim(plan);
          if (o === 'success') return plan;
          if (o === 'short') break;
        }
      }
      for (const takeoffX of takeoffs) {
        for (const holdT of HOLDS_GROUND) {
          let shortWithoutBrake = false;
          for (const brakeAt of BRAKES) {
            const plan: Plan = { target: target.id, dir, takeoffX, holdT, dashAt, brakeAt };
            const o = sim(plan);
            if (o === 'success') return plan;
            if (o === 'short') {
              if (brakeAt === null) shortWithoutBrake = true;
              break;
            }
          }
          if (shortWithoutBrake) break;
        }
      }
      if (dashAt === null) {
        // 已经跑到目标正下方（例如烟囱口就在头顶）：先停稳再原地起跳
        for (const holdT of HOLDS_GROUND) {
          for (const brakeAt of [0, ...BRAKES]) {
            const plan: Plan = { target: target.id, dir, takeoffX: null, holdT, dashAt: null, brakeAt, stand: true };
            const o = sim(plan);
            if (o === 'success') return plan;
            if (o === 'short') break;
          }
        }
      }
    }
    return null;
  }
  // 已在空中（接手交还、复位前）：只能决定按不按跳、何时冲刺、何时刹车
  const holds = body.vy < 0 && body.jumpHeld ? [Infinity, 0] : [0];
  const dashes = body.dashReady ? [null, 0, 0.06, 0.12, 0.2, 0.3] : [null];
  for (const dashAt of dashes) {
    for (const holdT of holds) {
      for (const brakeAt of BRAKES) {
        const plan: Plan = { target: target.id, dir, takeoffX: null, holdT, dashAt, brakeAt };
        const o = sim(plan);
        if (o === 'success') return plan;
        if (o === 'short') break;
      }
    }
  }
  return null;
}

/** 自动跑控制器：维护当前计划，落地后为下一块平台重新求解。 */
export class Autopilot {
  private runner: Runner | null = null;
  /** 最近一次站过的平台（空中求解时据此决定目标） */
  private lastGround: number | null = null;
  /** 当前计划的目标（渲染层不用；测试用） */
  get targetId(): number | null {
    return this.runner?.plan.target ?? null;
  }

  reset(): void {
    this.runner = null;
  }

  private chooseTarget(b: Body, view: RouteView): Platform | undefined {
    const here = view.byId(b.ground) ?? view.byId(this.lastGround);
    if (here) return view.next(here);
    // 没有参照：取前方最近的平台
    let best: Platform | undefined;
    for (const p of view.platforms) {
      if (p.x + p.w < b.x) continue;
      if (!best || p.x < best.x) best = p;
    }
    return best;
  }

  input(b: Body, view: RouteView): Input {
    if (b.ground !== null) this.lastGround = b.ground;
    if (this.runner && this.runner.phase === 'air' && b.ground !== null) this.runner = null;
    if (this.runner && !view.byId(this.runner.plan.target)) this.runner = null;
    if (!this.runner) {
      const target = this.chooseTarget(b, view);
      if (!target) return NO_INPUT;
      const plan = findPlan(b, target, view) ?? fallbackPlan(b, target, view);
      this.runner = newRunner(plan, b.ground === null);
    }
    return runnerInput(this.runner, b);
  }
}

function fallbackPlan(b: Body, target: Platform, view: RouteView): Plan {
  const dir: 1 | -1 = target.x + target.w / 2 >= b.x ? 1 : -1;
  const from = view.byId(b.ground);
  const edge = from ? (dir > 0 ? from.x + from.w - 2 : from.x + 2) : null;
  return { target: target.id, dir, takeoffX: edge, holdT: from ? Infinity : 0, dashAt: b.dashReady ? 0.3 : null, brakeAt: null };
}

/** 跑完给定路线（按 order 升序的平台）所需的结果：Route_Validator 的核心（Requirement 4.2、4.3）。 */
export interface TraverseResult {
  ok: boolean;
  /** 最后站上的平台在 route 中的下标 */
  reached: number;
  seconds: number;
}

export function traverse(route: readonly Platform[], start: Body, maxSeconds = 120): TraverseResult {
  const sorted = [...route].sort((a, b) => a.order - b.order);
  const view: RouteView = {
    platforms: sorted,
    byId: (id) => (id === null ? undefined : sorted.find((p) => p.id === id)),
    next: (p) => sorted.find((q) => q.order > p.order),
  };
  const goal = sorted[sorted.length - 1] as Platform;
  const pilot = new Autopilot();
  const b = cloneBody(start);
  let reached = Math.max(0, sorted.findIndex((p) => p.id === b.ground));
  const steps = Math.ceil(maxSeconds / STEP);
  const lowest = Math.max(...sorted.map((p) => p.y));
  for (let i = 0; i < steps; i += 1) {
    if (b.ground === goal.id) return { ok: true, reached: sorted.length - 1, seconds: i * STEP };
    const res = stepBody(b, pilot.input(b, view), sorted);
    if (res.hitTrap) return { ok: false, reached, seconds: i * STEP };
    if (res.landed) {
      const idx = sorted.findIndex((p) => p.id === res.landed?.id);
      if (idx < reached) return { ok: false, reached, seconds: i * STEP };
      reached = idx;
    }
    if (b.y > lowest + 200) return { ok: false, reached, seconds: i * STEP };
  }
  return { ok: b.ground === goal.id, reached, seconds: maxSeconds };
}

export { PHYS };
