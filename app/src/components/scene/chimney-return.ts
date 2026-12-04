// 主厅烟囱返场时间轴（rooftop-run-chimney-return Requirement 5.5、5.6；design 主厅返场时间轴）。
// 纯函数：给定返场已播放毫秒数，算出镜头、小肥鱼姿态与特效。Flip 版本房间倒置后跟着她转回正；
// Calm 版本（减弱动态效果 / 专注）房间始终正立，只换姿态与淡入淡出。
import { FISH_IDLE_ANCHOR, ROOM_H, ROOM_W, type RoomPoint } from '../../assets/layout';
import { RETURN_MS } from '../../engine/characters/scripts';
import type { EventType, ExcursionReturnKind } from '../../engine/types';

export type ReturnVariant = 'flip' | 'calm';
export type ReturnOutcome = 'manuscript' | 'empty' | 'interrupted';

export interface FishFrame {
  sheet: 'fall_roll' | 'tap_peace';
  cell: number;
}

export interface FishPose {
  /** 身体中心（房间坐标） */
  cx: number;
  cy: number;
  /** 相对房间的旋转：180 = 头朝下 */
  rotDeg: number;
  /** 沿身体轴的缩放（压扁以铁锅或脚底为基准由 pivot 决定） */
  sx: number;
  sy: number;
  /** 压扁基准：锅顶或脚底 */
  pivot: 'pot' | 'feet' | 'center';
  frame: FishFrame;
  opacity: number;
  /** 在壁炉框遮挡层之后（还在炉膛里） */
  behindFrame: boolean;
}

export interface ReturnFrame {
  variant: ReturnVariant;
  camera: { rotateDeg: number; scale: number; shakeX: number; shakeY: number };
  blackout: number;
  /** 房间旋转时露出的夜空底 */
  backdrop: boolean;
  speedLines: number;
  fish: FishPose[];
  /** 铁锅着地点与"铛"的进度 0..1 */
  clang: { at: RoomPoint; k: number } | null;
  dust: { at: RoomPoint; k: number; big: boolean }[];
  /** 炉口喷灰进度 0..1 */
  soot: number | null;
  stars: boolean;
  sparkle: number | null;
}

/** 舞台中心：翻转轴。她的身体中心正好落在这里，首尾两端房间都铺满画面。 */
export const RETURN_PIVOT: RoomPoint = { x: ROOM_W / 2, y: ROOM_H / 2 };
/** 身体中心到脚底 / 锅顶的距离（与站姿 230 px 身高一致） */
export const FISH_HALF = 115;
/** 铁锅着地点：炉前地板 */
export const POT_CONTACT: RoomPoint = { x: RETURN_PIVOT.x, y: RETURN_PIVOT.y + FISH_HALF };

const T = {
  blackEnd: 260,
  flyStart: 140,
  contact: 520,
  holdPot: 760,
  brace: 1150,
  flip: 1330,
  flipEnd: 2330,
  settleEnd: 2600,
  hop: 3000,
  hopEnd: 3400,
} as const;

const FLY_FROM: RoomPoint = { x: 925, y: 300 };
const FLY_MID: RoomPoint = { x: 905, y: 405 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - v) * (1 - v);
const easeInOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

export function returnOutcome(type: EventType, kind: ExcursionReturnKind): ReturnOutcome {
  if (kind === 'interrupted') return 'interrupted';
  return type === 'research.completed' ? 'manuscript' : 'empty';
}

/** 返场结束、跳回待机位时停在哪一帧：与下一步绑定使用的那一帧一致，衔接时不跳。 */
export function finalFrame(outcome: ReturnOutcome): FishFrame {
  return outcome === 'manuscript' ? { sheet: 'fall_roll', cell: 13 } : { sheet: 'tap_peace', cell: 0 };
}

function endingFrame(outcome: ReturnOutcome): FishFrame {
  if (outcome === 'manuscript') return { sheet: 'tap_peace', cell: 7 };
  if (outcome === 'interrupted') return { sheet: 'tap_peace', cell: 3 };
  return { sheet: 'tap_peace', cell: 0 };
}

const IDLE_CENTER: RoomPoint = { x: FISH_IDLE_ANCHOR.x, y: FISH_IDLE_ANCHOR.y - FISH_HALF };

function pose(p: Partial<FishPose> & Pick<FishPose, 'frame'>): FishPose {
  return {
    cx: RETURN_PIVOT.x,
    cy: RETURN_PIVOT.y,
    rotDeg: 0,
    sx: 1,
    sy: 1,
    pivot: 'center',
    opacity: 1,
    behindFrame: false,
    ...p,
  };
}

function quad(a: RoomPoint, b: RoomPoint, c: RoomPoint, s: number): RoomPoint {
  const u = 1 - s;
  return { x: u * u * a.x + 2 * u * s * b.x + s * s * c.x, y: u * u * a.y + 2 * u * s * b.y + s * s * c.y };
}

/** 跳回待机位的弧线（两种版本共用结尾）。 */
function hopPose(ms: number, outcome: ReturnOutcome): FishPose {
  const q = clamp01((ms - T.hop) / (T.hopEnd - T.hop));
  const from = RETURN_PIVOT;
  const x = from.x + (IDLE_CENTER.x - from.x) * q;
  const y = from.y + (IDLE_CENTER.y - from.y) * q - 46 * Math.sin(Math.PI * q);
  return pose({ cx: x, cy: y, frame: finalFrame(outcome), pivot: 'feet', rotDeg: -6 * Math.sin(Math.PI * q) });
}

function settledPose(ms: number, outcome: ReturnOutcome): FishPose {
  const k = clamp01((ms - T.hopEnd) / 200);
  const sy = 1 - 0.06 * Math.exp(-k * 5) * Math.cos(k * 8);
  return pose({ cx: IDLE_CENTER.x, cy: IDLE_CENTER.y, frame: finalFrame(outcome), pivot: 'feet', sy, sx: 2 - sy });
}

export function returnFrame(msRaw: number, variant: ReturnVariant, outcome: ReturnOutcome): ReturnFrame {
  const ms = Math.max(0, Math.min(RETURN_MS, msRaw));
  const out: ReturnFrame = {
    variant,
    camera: { rotateDeg: 0, scale: 1, shakeX: 0, shakeY: 0 },
    blackout: ms < T.blackEnd ? 1 - easeOut(ms / T.blackEnd) : 0,
    backdrop: false,
    speedLines: 0,
    fish: [],
    clang: ms >= T.contact && ms < T.contact + 480 ? { at: POT_CONTACT, k: (ms - T.contact) / 480 } : null,
    dust: [],
    soot: ms < 700 ? ms / 700 : null,
    stars: outcome === 'interrupted' && ms >= T.contact && ms < T.hopEnd,
    sparkle: outcome === 'manuscript' && ms >= T.settleEnd && ms < T.hop + 200 ? (ms - T.settleEnd) / 600 : null,
  };
  const dust = (at: RoomPoint, start: number, len: number, big: boolean) => {
    if (ms >= start && ms < start + len) out.dust.push({ at, k: (ms - start) / len, big });
  };
  dust(POT_CONTACT, T.contact, 620, true);
  dust({ x: RETURN_PIVOT.x, y: RETURN_PIVOT.y + FISH_HALF }, T.flipEnd, 520, false);
  dust({ x: FISH_IDLE_ANCHOR.x, y: FISH_IDLE_ANCHOR.y }, T.hopEnd, 420, false);

  if (variant === 'calm') return calmFrame(ms, outcome, out);

  // ---------------------------------------------------------------- Flip：镜头
  let theta = 180;
  let zoom = 1.04;
  if (ms >= T.brace && ms < T.flip) theta = 180 + 8 * easeOut((ms - T.brace) / (T.flip - T.brace));
  else if (ms >= T.flip && ms < T.flipEnd) {
    // 镜头跟着她转：比她晚 70 ms 起步，冲过头 6° 再回弹
    const lag = clamp01((ms - T.flip - 70) / (T.flipEnd - T.flip - 70));
    theta = 188 - 194 * easeInOut(lag);
    const p = (ms - T.flip) / (T.flipEnd - T.flip);
    zoom = 1.04 + 0.22 * Math.sin(Math.PI * p);
    out.speedLines = p > 0.12 && p < 0.88 ? Math.sin(((p - 0.12) / 0.76) * Math.PI) : 0;
  } else if (ms >= T.flipEnd && ms < T.settleEnd) {
    const k = (ms - T.flipEnd) / (T.settleEnd - T.flipEnd);
    theta = -6 * Math.exp(-k * 4) * Math.cos(k * 7.5) * (1 - k);
    zoom = 1 + 0.04 * (1 - k) * (1 - k);
  } else if (ms >= T.settleEnd) {
    theta = 0;
    zoom = 1;
  }
  if (ms >= T.brace && ms < T.flip) zoom = 1.04 + 0.03 * easeOut((ms - T.brace) / (T.flip - T.brace));
  // 铛的一下：镜头往里顶一下再弹回
  if (ms >= T.contact && ms < T.contact + 180) zoom += 0.035 * Math.sin((Math.PI * (ms - T.contact)) / 180);
  out.camera.rotateDeg = theta;
  out.camera.scale = zoom;
  out.backdrop = ms < T.settleEnd;
  if (ms >= T.contact && ms < T.contact + 360) {
    const u = (ms - T.contact) / 360;
    const amp = 12 * (1 - u) * (1 - u);
    out.camera.shakeX = amp * Math.sin(u * 42);
    out.camera.shakeY = amp * 0.6 * Math.cos(u * 35);
  }

  // ---------------------------------------------------------------- Flip：小肥鱼
  if (ms < T.flyStart) return out;
  if (ms < T.contact) {
    const s = (ms - T.flyStart) / (T.contact - T.flyStart);
    const at = quad(FLY_FROM, FLY_MID, RETURN_PIVOT, s * s);
    out.fish.push(pose({ cx: at.x, cy: at.y, rotDeg: 180 - 14 * (1 - s), frame: { sheet: 'fall_roll', cell: 1 }, behindFrame: s < 0.42, pivot: 'pot' }));
    return out;
  }
  if (ms < T.brace) {
    // 铁锅先着地：沿身体轴压扁再回弹；随后像插在地上一样晃两下，扶住锅
    const k = (ms - T.contact) / 1000;
    const squash = Math.exp(-k * 9) * Math.cos(k * 26);
    const wobble = 9 * Math.sin((2 * Math.PI * (ms - T.contact)) / 260) * Math.exp(-(ms - T.contact) / 260);
    const frame: FishFrame = ms < T.holdPot ? { sheet: 'fall_roll', cell: 0 } : { sheet: 'tap_peace', cell: 3 };
    out.fish.push(pose({ rotDeg: 180 + wobble, sy: 1 - 0.18 * squash, sx: 1 + 0.12 * squash, frame, pivot: 'pot' }));
    return out;
  }
  if (ms < T.flip) {
    const k = easeOut((ms - T.brace) / (T.flip - T.brace));
    out.fish.push(pose({ rotDeg: 180, sy: 1 - 0.07 * k, sx: 1 + 0.04 * k, frame: { sheet: 'fall_roll', cell: 11 }, pivot: 'pot' }));
    return out;
  }
  if (ms < T.flipEnd) {
    // 扶锅站直：她在房间里转 +180°（领先镜头），镜头转 −180°，屏幕上她基本保持直立
    const p = (ms - T.flip) / (T.flipEnd - T.flip);
    const psi = 180 + 180 * easeInOut(p);
    const cell = p < 0.35 ? 11 : p < 0.7 ? 12 : 13;
    const stretch = 0.05 * Math.sin(Math.PI * p);
    out.fish.push(pose({ rotDeg: psi, sy: 1 + stretch, sx: 1 - stretch * 0.5, frame: { sheet: 'fall_roll', cell } }));
    return out;
  }
  if (ms < T.settleEnd) {
    const k = (ms - T.flipEnd) / (T.settleEnd - T.flipEnd);
    const sq = Math.exp(-k * 6) * Math.cos(k * 10);
    out.fish.push(pose({ sy: 1 - 0.1 * sq, sx: 1 + 0.06 * sq, frame: { sheet: 'fall_roll', cell: 13 }, pivot: 'feet' }));
    return out;
  }
  if (ms < T.hop) {
    const k = (ms - T.settleEnd) / (T.hop - T.settleEnd);
    const shrug = outcome === 'empty' ? 0.03 * Math.sin(Math.PI * k) : 0;
    out.fish.push(pose({ frame: endingFrame(outcome), pivot: 'feet', sy: 1 - shrug, sx: 1 + shrug }));
    return out;
  }
  out.fish.push(ms < T.hopEnd ? hopPose(ms, outcome) : settledPose(ms, outcome));
  return out;
}

function calmFrame(ms: number, outcome: ReturnOutcome, out: ReturnFrame): ReturnFrame {
  out.dust = out.dust.filter((d) => !d.big);
  if (ms < T.contact) return out;
  if (ms < 1600) {
    // 头朝下、铁锅着地、扶锅：静止姿态淡入；1400 起交叉淡化成站姿
    const fadeIn = clamp01((ms - T.contact) / 140);
    const cross = clamp01((ms - 1400) / 200);
    out.fish.push(pose({ rotDeg: 180, frame: { sheet: 'tap_peace', cell: 3 }, opacity: fadeIn * (1 - cross), pivot: 'pot' }));
    if (cross > 0) out.fish.push(pose({ frame: { sheet: 'fall_roll', cell: 13 }, opacity: cross, pivot: 'feet' }));
    return out;
  }
  if (ms < T.settleEnd) {
    out.fish.push(pose({ frame: { sheet: 'fall_roll', cell: 13 }, pivot: 'feet' }));
    return out;
  }
  if (ms < T.hop) {
    out.fish.push(pose({ frame: endingFrame(outcome), pivot: 'feet' }));
    return out;
  }
  if (ms < 3200) {
    out.fish.push(pose({ frame: endingFrame(outcome), pivot: 'feet', opacity: 1 - clamp01((ms - T.hop) / 200) }));
    return out;
  }
  out.fish.push(pose({ cx: IDLE_CENTER.x, cy: IDLE_CENTER.y, frame: finalFrame(outcome), pivot: 'feet', opacity: clamp01((ms - 3200) / 200) }));
  return out;
}
