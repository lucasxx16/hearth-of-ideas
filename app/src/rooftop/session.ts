// 屋顶跑酷会话（rooftop-run-chimney-return Requirements 2、5.3、6.1）：
// 控制权交接、失手复位、正常返程（落地 → 接回家路线 → 钻烟囱）与中断返程（🗿 → 脚下一空 → 掉进烟囱）。
// 只按固定步长推进，不读时钟、不用随机数，渲染层只读状态。
import { Autopilot } from './autopilot';
import { NO_INPUT, PHYS, STEP, newBody, platformReady, stepBody, type Body, type Input, type Platform } from './physics';
import { FALL_DEPTH, MEADOW_LOOP, World } from './route';
import type { RooftopTheme } from './scenery';

export const VIEW_W = 418;
export const VIEW_H = 235;

export type ControlMode = 'auto' | 'player' | 'locked';
export type SessionPhase = 'spawn' | 'run' | 'wait_land' | 'splice' | 'run_home' | 'dive' | 'moai' | 'fall' | 'iris' | 'done';
export type ReturnKind = 'normal' | 'interrupted';

export type FxKind = 'jump' | 'land' | 'dash' | 'respawn' | 'build' | 'thud' | 'crack' | 'soot' | 'pop';
export interface FxEvent {
  kind: FxKind;
  x: number;
  y: number;
  power: number;
  facing: 1 | -1;
}

export interface KeyState {
  left: boolean;
  right: boolean;
  jump: boolean;
  down: boolean;
  /** 自上次 update 以来新按下的次数（由渲染层累加，会话消费） */
  jumpPresses: number;
  dashPresses: number;
  /** 自上次 update 以来有任何游戏键按下 */
  anyPress: boolean;
}

export function emptyKeys(): KeyState {
  return { left: false, right: false, jump: false, down: false, jumpPresses: 0, dashPresses: 0, anyPress: false };
}

export type FishAnim = 'idle' | 'run' | 'rise' | 'fall' | 'dash' | 'crouch' | 'dizzy' | 'tumble' | 'dive' | 'pop';

export interface FishLook {
  anim: FishAnim;
  facing: 1 | -1;
  /** 跑步相位（弧度） */
  runPhase: number;
  speed?: number;
  vy?: number;
  grounded?: boolean;
  landing?: number;
  support?: { left: number; right: number };
  /** 整体旋转（弧度，0 = 头朝上） */
  rot: number;
  /** 竖向压扁（1 = 原样） */
  squash: number;
  /** 世界坐标 y：低于它的部分不画（钻进 / 冒出烟囱口） */
  clipY: number | null;
  dizzy: boolean;
  /** 复位后闪烁 */
  blink: boolean;
}

export interface MoaiState {
  x: number;
  /** 底边 */
  y: number;
  scale: number;
  alpha: number;
  stage: 'appear' | 'talk' | 'pause' | 'slam' | 'sit';
}

/** 玩家多久不按键就把控制权交还给她 */
export const PLAYER_IDLE_HANDBACK_S = 4;
/** 结束事件到达时最多等她落地这么久，之后由自动跑接管 */
export const WAIT_LAND_MAX_S = 2.5;

const MOAI = {
  appear: 0.2,
  talkEnd: 1.85,
  pauseEnd: 2.3,
  slamEnd: 2.42,
  breakAt: 2.85,
} as const;

export class RooftopSession {
  readonly world: World;
  readonly body: Body;
  private readonly pilot = new Autopilot();
  control: ControlMode = 'auto';
  phase: SessionPhase = 'spawn';
  /** 会话秒 */
  t = 0;
  phaseT = 0;
  cam: { x: number; y: number };
  shakeT = 0;
  shakeMag = 0;
  /** 渲染层每帧取走 */
  events: FxEvent[] = [];
  returnKind: ReturnKind | null = null;
  moai: MoaiState | null = null;
  /** 回家路线终点（自家烟囱口） */
  goal: Platform | null = null;
  /** 黑圈收拢进度 0..1 */
  iris = 0;
  playerIdle = 0;
  onArrived: (() => void) | null = null;
  private checkpoint: number;
  private checkpointX: number;
  private acc = 0;
  private runPhase = 0;
  private rot = 0;
  private dizzy = false;
  private blinkT = 0;
  private clipY: number | null = null;
  private moaiPlatform: Platform | null = null;

  constructor(theme: RooftopTheme = 'hearth-night') {
    this.world = new World(theme === 'windmeadow' ? MEADOW_LOOP : undefined);
    const chimney = this.world.startChimney;
    this.world.ensureAhead(0, 0);
    // 从自家烟囱口里冒出来
    this.body = newBody(chimney.x + chimney.w / 2, chimney.y + 16, null);
    this.body.vy = -270;
    this.checkpoint = chimney.id;
    this.checkpointX = this.body.x;
    this.clipY = chimney.y;
    this.cam = this.camTarget();
    this.emit('pop', this.body.x, chimney.y, 1);
  }

  // ---------------------------------------------------------------- 外部命令
  /** 玩家接手（只在自由奔跑阶段有效）。 */
  takeOver(): void {
    if (this.control === 'auto' && this.canPlayerControl()) {
      this.control = 'player';
      this.playerIdle = 0;
    }
  }

  handBack(): void {
    if (this.control === 'player') {
      this.control = 'auto';
      this.pilot.reset();
    }
  }

  /** 本轮研究结束：等她落地后开始回家。重复调用忽略。 */
  beginHoming(kind: ReturnKind): void {
    if (this.returnKind !== null) return;
    this.returnKind = kind;
    if (this.phase === 'spawn' || this.phase === 'run') this.setPhase('wait_land');
  }

  get done(): boolean {
    return this.phase === 'done';
  }

  canPlayerControl(): boolean {
    return this.phase === 'run' || this.phase === 'wait_land' || this.phase === 'spawn';
  }

  /** 按真实经过的秒数推进（内部按 1/120 s 固定步长）。 */
  update(dt: number, keys: KeyState): void {
    if (this.phase === 'done') return;
    if (keys.anyPress) {
      if (this.control === 'auto') this.takeOver();
      this.playerIdle = 0;
    } else if (this.control === 'player') {
      const holding = keys.left || keys.right || keys.jump || keys.down;
      this.playerIdle = holding ? 0 : this.playerIdle + dt;
      if (this.playerIdle >= PLAYER_IDLE_HANDBACK_S) this.handBack();
    }
    this.acc += Math.min(0.1, Math.max(0, dt));
    let jumpPresses = keys.jumpPresses;
    let dashPresses = keys.dashPresses;
    while (this.acc >= STEP) {
      if (this.done) break;
      this.acc -= STEP;
      const inp: Input = {
        left: keys.left,
        right: keys.right,
        jump: keys.jump || jumpPresses > 0,
        jumpPressed: jumpPresses > 0,
        dashPressed: dashPresses > 0,
        down: keys.down,
      };
      jumpPresses = Math.max(0, jumpPresses - 1);
      dashPresses = Math.max(0, dashPresses - 1);
      this.step(inp);
    }
    keys.jumpPresses = 0;
    keys.dashPresses = 0;
    keys.anyPress = false;
  }

  // ---------------------------------------------------------------- 推进
  private setPhase(p: SessionPhase): void {
    this.phase = p;
    this.phaseT = 0;
  }

  private emit(kind: FxKind, x: number, y: number, power: number): void {
    this.events.push({ kind, x, y, power, facing: this.body.facing });
  }

  private shake(mag: number, t: number): void {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeT = Math.max(this.shakeT, t);
  }

  step(playerInput: Input): void {
    this.t += STEP;
    this.phaseT += STEP;
    this.blinkT = Math.max(0, this.blinkT - STEP);
    this.shakeT = Math.max(0, this.shakeT - STEP);
    if (this.shakeT === 0) this.shakeMag = 0;
    const w = this.world;
    if (this.canPlayerControl()) {
      w.ensureAhead(Math.min(this.body.y, w.byId(this.checkpoint)?.y ?? this.body.y), this.t);
      w.prune(this.body.y, new Set([this.checkpoint]));
    }

    switch (this.phase) {
      case 'spawn':
      case 'run':
      case 'wait_land':
        this.freeRun(playerInput);
        break;
      case 'splice':
        this.physics(NO_INPUT);
        this.respawnIfFallen();
        if (this.phaseT >= 0.55) {
          this.pilot.reset();
          this.setPhase('run_home');
        }
        break;
      case 'run_home':
        this.physics(this.pilot.input(this.body, w));
        if (this.goal && this.body.ground === this.goal.id) this.startDive();
        else this.respawnIfFallen();
        break;
      case 'dive':
        this.stepDive();
        break;
      case 'moai':
        this.stepMoai();
        break;
      case 'fall':
        this.stepFall();
        break;
      case 'iris':
        this.iris = Math.min(1, this.phaseT / 0.35);
        if (this.iris >= 1) {
          this.setPhase('done');
          this.onArrived?.();
        }
        break;
      case 'done':
        break;
    }
    this.updateCamera();
  }

  private physics(inp: Input): void {
    const b = this.body;
    const res = stepBody(b, inp, this.world.platforms.filter((p) => platformReady(p, this.t)), STEP, this.canPlayerControl());
    if (res.hitTrap) {
      this.respawn();
      return;
    }
    if (res.jumped) this.emit('jump', b.x, b.y, 1);
    if (res.dashed) this.emit('dash', b.x, b.y - 10, 1);
    if (res.landed) {
      this.checkpoint = res.landed.id;
      this.checkpointX = b.x;
      this.emit('land', b.x, b.y, Math.min(1, b.lastImpact / PHYS.MAX_FALL));
    }
    if (Math.abs(b.vx) > 1 && b.ground !== null) this.runPhase += (Math.abs(b.vx) * STEP) / 6.8;
    if (this.clipY !== null && b.y < this.clipY - 30) this.clipY = null; // 已完全冒出烟囱口
  }

  private freeRun(playerInput: Input): void {
    const b = this.body;
    let inp: Input;
    if (this.phase === 'spawn') inp = NO_INPUT;
    else if (this.control === 'player') inp = playerInput;
    else inp = this.pilot.input(b, this.world);
    this.physics(inp);
    if (this.phase === 'spawn' && b.ground !== null) {
      this.setPhase(this.returnKind ? 'wait_land' : 'run');
    }
    this.respawnIfFallen();
    if (this.phase === 'wait_land') {
      if (b.ground !== null) {
        if (this.returnKind === 'interrupted') this.startMoai();
        else this.startSplice();
      } else if (this.phaseT > WAIT_LAND_MAX_S && this.control === 'player') {
        this.control = 'auto';
        this.pilot.reset();
      }
    }
  }

  private respawnIfFallen(): void {
    const b = this.body;
    const at = this.world.byId(this.checkpoint);
    if (b.y > (at?.y ?? this.cam.y + VIEW_H) + 124) this.respawn();
  }

  private respawn(): void {
    const b = this.body;
    const at = this.world.byId(this.checkpoint);
    if (!at) return;
    const facing = b.facing;
    Object.assign(b, newBody(this.checkpointX, at.y, at.id));
    b.facing = facing;
    this.pilot.reset();
    this.blinkT = 0.6;
    this.clipY = null;
    this.emit('respawn', b.x, b.y, 1);
  }

  // ---------------------------------------------------------------- 正常返程
  private startSplice(): void {
    const from = this.world.byId(this.body.ground);
    if (!from) return;
    this.control = 'locked';
    this.goal = this.world.spliceHome(from, this.t);
    for (const p of this.world.platforms) if (p.order > from.order) this.emit('build', p.x + p.w / 2, p.y, 1);
    this.setPhase('splice');
  }

  private startDive(): void {
    this.control = 'locked';
    this.setPhase('dive');
  }

  private stepDive(): void {
    const b = this.body;
    const g = this.goal;
    if (!g) return;
    const cx = g.x + g.w / 2;
    const t = this.phaseT;
    if (t < 0.1) {
      b.vx = 0;
      b.y = g.y;
      return;
    }
    if (b.ground !== null) {
      // 小跳起来，在顶点翻成头朝下
      b.ground = null;
      b.vy = -170;
      this.emit('jump', b.x, b.y, 0.6);
    }
    b.vy = Math.min(PHYS.MAX_FALL, b.vy + PHYS.G_DOWN * STEP);
    b.y += b.vy * STEP;
    b.x += (cx - b.x) * Math.min(1, 12 * STEP);
    if (b.vy > -60) this.rot = Math.min(Math.PI, this.rot + (Math.PI / 0.14) * STEP);
    if (b.y > g.y - 4) this.clipY = g.y;
    if (b.y > g.y + 36) {
      this.emit('soot', cx, g.y, 1);
      this.setPhase('iris');
    }
  }

  // ---------------------------------------------------------------- 中断返程
  private startMoai(): void {
    const b = this.body;
    const p = this.world.byId(b.ground);
    if (!p) return;
    this.control = 'locked';
    this.moaiPlatform = p;
    const right = b.x + 22 <= p.x + p.w + 4;
    this.moai = { x: right ? b.x + 22 : b.x - 22, y: p.y - 46, scale: 0, alpha: 1, stage: 'appear' };
    this.emit('pop', this.moai.x, this.moai.y - 12, 1);
    this.setPhase('moai');
  }

  private stepMoai(): void {
    const m = this.moai;
    const p = this.moaiPlatform;
    const b = this.body;
    if (!m || !p) return;
    const t = this.phaseT;
    // 她停下来抬头看
    if (b.ground !== null) b.facing = m.x >= b.x ? 1 : -1;
    if (t < MOAI.appear) {
      const k = t / MOAI.appear;
      m.scale = k < 0.7 ? (k / 0.7) * 1.12 : 1.12 - ((k - 0.7) / 0.3) * 0.12;
      m.stage = 'appear';
    } else if (t < MOAI.talkEnd) {
      m.scale = 1;
      m.stage = 'talk';
    } else if (t < MOAI.pauseEnd) {
      m.stage = 'pause';
    } else if (t < MOAI.slamEnd) {
      m.stage = 'slam';
      const k = (t - MOAI.pauseEnd) / (MOAI.slamEnd - MOAI.pauseEnd);
      m.y = p.y - 46 + 46 * k * k;
    } else if (m.stage === 'slam') {
      m.stage = 'sit';
      m.y = p.y;
      this.emit('thud', m.x, p.y, 1);
      this.shake(7, 0.42);
      this.dizzy = true;
      if (b.ground !== null) {
        b.ground = null;
        b.vy = -150;
      }
    }
    this.physics(NO_INPUT);
    if (t >= MOAI.breakAt && m.stage === 'sit') {
      // 脚下一空：平台碎了，自家烟囱口就在正下方
      this.world.breakPlatform(p.id, this.t);
      this.emit('crack', p.x + p.w / 2, p.y, 1);
      this.goal = this.world.placeHomeBelow(Math.round(b.x), p.y + FALL_DEPTH, this.t);
      b.ground = null;
      b.vy = Math.max(b.vy, 20);
      this.setPhase('fall');
    }
  }

  private stepFall(): void {
    const b = this.body;
    const g = this.goal;
    if (!g) return;
    const cx = g.x + g.w / 2;
    b.vy = Math.min(PHYS.MAX_FALL, b.vy + PHYS.G_DOWN * STEP);
    b.y += b.vy * STEP;
    b.vx = Math.max(-100, Math.min(100, (cx - b.x) * 5));
    b.x += b.vx * STEP;
    const toGo = g.y - b.y;
    if (toGo > 96) this.rot += 10 * STEP;
    else {
      // 快到烟囱口：转到最近的"头朝下"角度（倒栽葱）
      const TAU = 2 * Math.PI;
      const delta = ((((Math.PI - this.rot) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
      const stepMax = 22 * STEP;
      this.rot += Math.max(-stepMax, Math.min(stepMax, delta));
    }
    if (this.moai && this.phaseT > 1.0) this.moai.alpha = Math.max(0, this.moai.alpha - STEP * 2);
    if (b.y > g.y - 4) this.clipY = g.y;
    if (b.y > g.y + 36) {
      this.emit('soot', cx, g.y, 1);
      this.setPhase('iris');
    }
  }

  // ---------------------------------------------------------------- 镜头与外观
  private camTarget(): { x: number; y: number } {
    const b = this.body;
    if (this.phase === 'fall') return { x: b.x - VIEW_W * 0.5, y: b.y - VIEW_H * 0.42 };
    return { x: b.x - VIEW_W * 0.5 + b.facing * 18, y: b.y - VIEW_H * 0.73 };
  }

  private updateCamera(): void {
    const target = this.camTarget();
    const fast = this.phase === 'fall' || this.phase === 'dive';
    const kx = 1 - Math.exp(-STEP * (fast ? 8 : 5));
    const ky = 1 - Math.exp(-STEP * (fast ? 11 : 5));
    this.cam.x += (target.x - this.cam.x) * kx;
    // 竖直方向留一点死区，小跳时画面不跟着颠
    const dy = target.y - this.cam.y;
    const dead = fast ? 0 : 14;
    if (Math.abs(dy) > dead) this.cam.y += (dy - Math.sign(dy) * dead) * ky;
  }

  look(): FishLook {
    const b = this.body;
    let anim: FishAnim;
    const inChimney = this.phase === 'iris' || this.phase === 'done';
    if (inChimney) anim = 'dive';
    else if (this.phase === 'dive' && this.phaseT < 0.1) anim = 'crouch';
    else if (this.phase === 'dive') anim = this.rot > 1.2 ? 'dive' : 'rise';
    else if (this.phase === 'fall') anim = this.goal && this.goal.y - b.y < 70 ? 'dive' : 'tumble';
    else if (this.phase === 'spawn' && b.vy < 0) anim = 'pop';
    else if (this.dizzy && b.ground !== null) anim = 'dizzy';
    else if (b.dashT > 0) anim = 'dash';
    else if (b.ground === null) anim = b.vy < -30 ? 'rise' : 'fall';
    else if (Math.abs(b.vx) > 12) anim = 'run';
    else anim = 'idle';
    const impact = Math.min(1, b.lastImpact / 380);
    const squash = b.landT > 0 ? 1 - 0.28 * (b.landT / PHYS.LAND_SQUASH_T) * (0.35 + 0.65 * impact) : 1;
    let rot = 0;
    if (anim === 'tumble') rot = this.rot;
    else if (anim === 'dive' || this.phase === 'dive' || this.phase === 'fall') rot = this.rot;
    const support = this.world.byId(b.ground);
    return {
      anim,
      speed: Math.abs(b.vx) / PHYS.RUN,
      vy: b.vy,
      grounded: b.ground !== null,
      landing: Math.min(1, b.landT / PHYS.LAND_SQUASH_T) * impact,
      ...(support ? { support: { left: support.x - b.x, right: support.x + support.w - b.x } } : {}),
      facing: b.facing,
      runPhase: this.runPhase,
      rot,
      squash,
      clipY: this.clipY,
      dizzy: this.dizzy,
      blink: this.blinkT > 0 && Math.floor(this.blinkT * 20) % 2 === 0,
    };
  }
}
