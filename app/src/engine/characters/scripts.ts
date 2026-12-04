import type { ArchiveRecord, EventType, ExcursionReturnKind } from '../types';
import type {
  ClaudeState,
  FishState,
  ImpState,
  MessageKey,
  PenguinState,
  PropId,
  RoomPointId,
  VfxId,
} from './states';

export type StagedCharacter = 'fish' | 'penguin' | 'imp' | 'claude';

export interface CharacterPose<S extends string = string> {
  /** 即动作标识 */
  state: S;
  /** 气泡文案键；气泡同时显示所演事件的 Data_Source 标签 */
  bubbleKey?: MessageKey;
  zzz: boolean;
  props?: readonly PropId[];
}

export interface CharacterBoard {
  readonly fish: CharacterPose<FishState>;
  readonly penguin: CharacterPose<PenguinState>;
  readonly imp: CharacterPose<ImpState>;
  readonly claude: CharacterPose<ClaudeState>;
}

export interface PerformanceStep {
  atMs: number;
  durationMs: number;
  character: StagedCharacter;
  pose: CharacterPose;
}

export interface PerformanceEffect {
  vfx: VfxId;
  atMs: number;
  durationMs: number;
  /** 特效挂在哪个角色身上或哪个房间点上 */
  anchor: StagedCharacter | RoomPointId;
}

export interface PropMotion {
  prop: PropId;
  from: RoomPointId;
  to: RoomPointId;
  atMs: number;
  durationMs: number;
}

export interface PerformanceScript {
  eventType: EventType;
  steps: readonly PerformanceStep[];
  effects: readonly PerformanceEffect[];
  propMotions: readonly PropMotion[];
  naturalDurationMs: number;
  /** 只有 review.rejected 为 true；Burn_Effect 只是渲染层表现，不改档案 */
  burn: boolean;
  withIntro: boolean;
  /** 以屋顶返场开头（第一步为 fish.chimney_return） */
  withReturn?: ExcursionReturnKind;
}

/** 默认状态：小肥鱼壁炉前待机，企鹅与小恶魔打盹，Claude 大小姐在右侧扶手椅静静阅读。 */
export const DEFAULT_BOARD: CharacterBoard = Object.freeze({
  fish: Object.freeze({ state: 'fish.idle', zzz: false }),
  penguin: Object.freeze({ state: 'penguin.doze', zzz: true }),
  imp: Object.freeze({ state: 'imp.doze', zzz: true }),
  claude: Object.freeze({ state: 'claude.reading', zzz: false }),
}) as CharacterBoard;

/** fall-roll 16 帧 @12fps ≈ 1333 ms，不超过 Requirement 11.9 的 1500 ms */
export const INTRO_MS = 1333;

interface EventScriptSpec {
  steps: PerformanceStep[];
  effects: PerformanceEffect[];
  propMotions: PropMotion[];
  natural: number;
  /** 本身以 fall-roll 入场开头（与批次开场合并为一次入场） */
  startsWithEntrance: boolean;
}

function fish(atMs: number, durationMs: number, state: FishState, bubbleKey?: MessageKey, props?: PropId[]): PerformanceStep {
  return { atMs, durationMs, character: 'fish', pose: { state, bubbleKey, zzz: false, props } };
}
function penguin(atMs: number, durationMs: number, state: PenguinState, bubbleKey?: MessageKey, props?: PropId[]): PerformanceStep {
  return { atMs, durationMs, character: 'penguin', pose: { state, bubbleKey, zzz: false, props } };
}
function imp(atMs: number, durationMs: number, state: ImpState, bubbleKey: MessageKey): PerformanceStep {
  return { atMs, durationMs, character: 'imp', pose: { state, bubbleKey, zzz: false } };
}
function claude(atMs: number, durationMs: number, state: ClaudeState, bubbleKey?: MessageKey): PerformanceStep {
  return { atMs, durationMs, character: 'claude', pose: { state, bubbleKey, zzz: false } };
}
function fx(vfx: VfxId, atMs: number, durationMs: number, anchor: PerformanceEffect['anchor']): PerformanceEffect {
  return { vfx, atMs, durationMs, anchor };
}

function specFor(type: EventType): EventScriptSpec {
  const none = { effects: [] as PerformanceEffect[], propMotions: [] as PropMotion[], startsWithEntrance: false };
  switch (type) {
    case 'research.started':
      return { ...none, natural: 1800, steps: [fish(0, 1800, 'fish.leaving', 'bubble.research.started')] };
    case 'research.progress':
      return {
        ...none,
        natural: 2000,
        steps: [fish(0, 2000, 'fish.tap_pot', 'bubble.research.progress')],
        effects: [fx('steam', 200, 1800, 'fish')],
      };
    case 'research.completed':
      return {
        ...none,
        startsWithEntrance: true,
        natural: 2533,
        steps: [fish(0, 2533, 'fish.entrance_manuscript', 'bubble.research.completed', ['paper.manuscript'])],
      };
    case 'research.failed':
      return {
        ...none,
        startsWithEntrance: true,
        natural: 2533,
        steps: [fish(0, 2533, 'fish.entrance_empty_handed', 'bubble.research.failed')],
        effects: [fx('smoke', 1333, 1200, 'fish')],
      };
    case 'research.empty':
      return {
        ...none,
        natural: 2400,
        steps: [fish(0, 2400, 'fish.searched_empty', 'bubble.research.empty')],
        effects: [fx('icon.empty', 0, 2400, 'fish')],
      };
    case 'research.blocked':
      return {
        ...none,
        natural: 2400,
        steps: [fish(0, 2400, 'fish.blocked_gate', 'bubble.research.blocked')],
        effects: [fx('icon.lock', 0, 2400, 'fish')],
      };
    case 'research.unknown':
      return {
        ...none,
        natural: 2400,
        steps: [fish(0, 2400, 'fish.timed_out', 'bubble.research.unknown')],
        effects: [fx('icon.hourglass', 0, 2400, 'fish')],
      };
    case 'review.started':
      return {
        ...none,
        natural: 2200,
        steps: [
          fish(0, 2200, 'fish.handover'),
          penguin(0, 2200, 'penguin.receive', 'bubble.review.started', ['paper.manuscript']),
          claude(0, 2200, 'claude.think'),
        ],
        propMotions: [{ prop: 'paper.manuscript', from: 'fish_hand', to: 'penguin_lap', atMs: 0, durationMs: 900 }],
      };
    case 'review.accepted':
      return {
        ...none,
        natural: 2600,
        steps: [
          fish(0, 2600, 'fish.celebrate'),
          penguin(0, 2600, 'penguin.approve_shelve', 'bubble.review.accepted'),
          claude(0, 2600, 'claude.opinion'),
        ],
        effects: [fx('sparkle', 0, 2600, 'fish')],
        propMotions: [{ prop: 'paper.manuscript', from: 'penguin_lap', to: 'bookshelf', atMs: 700, durationMs: 1200 }],
      };
    case 'review.rejected':
      return {
        ...none,
        natural: 2600,
        steps: [
          penguin(0, 2600, 'penguin.toss_burn', 'bubble.review.rejected'),
          claude(0, 2600, 'claude.opinion'),
        ],
        effects: [fx('burn', 1300, 1200, 'firebox')],
        propMotions: [{ prop: 'paper.manuscript', from: 'penguin_lap', to: 'firebox', atMs: 500, durationMs: 800 }],
      };
    case 'review.revision_requested':
      return {
        ...none,
        natural: 2400,
        steps: [
          penguin(0, 1200, 'penguin.stamp_return', 'bubble.review.revision_requested'),
          claude(0, 2400, 'claude.opinion'),
          fish(1200, 1200, 'fish.tap_pot', 'bubble.fish.revising'),
        ],
        effects: [fx('stamp', 200, 900, 'penguin_lap'), fx('steam', 1300, 1100, 'fish')],
        propMotions: [{ prop: 'paper.stamped', from: 'penguin_lap', to: 'fish_hand', atMs: 600, durationMs: 600 }],
      };
    case 'review.blocked':
      return {
        ...none,
        natural: 2200,
        steps: [
          penguin(0, 2200, 'penguin.review_blocked', 'bubble.review.blocked', ['paper.manuscript']),
          claude(0, 2200, 'claude.lower_book'),
        ],
        effects: [fx('icon.pause', 0, 2200, 'penguin')],
      };
    case 'compliance.warning':
      return {
        ...none,
        natural: 2400,
        steps: [imp(0, 2400, 'imp.license_risk', 'bubble.compliance.warning')],
        effects: [fx('wavy.red', 200, 2200, 'imp')],
      };
    case 'compliance.clear':
      return {
        ...none,
        natural: 2200,
        steps: [imp(0, 2200, 'imp.no_conflict', 'bubble.compliance.clear')],
        effects: [fx('seal.green', 200, 2000, 'imp')],
      };
    case 'compliance.unknown':
      return {
        ...none,
        natural: 2200,
        steps: [imp(0, 2200, 'imp.undetermined', 'bubble.compliance.unknown')],
        effects: [fx('icon.question', 200, 2000, 'imp')],
      };
    case 'system.disconnected':
      // 不入队；Fox_Guard 由连接状态派生（Requirement 11.8、12.19）。防御性返回空脚本。
      return { ...none, natural: 0, steps: [] };
  }
}

/**
 * 屋顶返场：主厅倒置 → 倒栽葱落地 → 扶锅站直 → 屋子回正 → 跳回待机位。
 * 时长固定，减弱动态效果版本用同一时间轴（rooftop-run-chimney-return design R7）。
 */
export const RETURN_MS = 3600;
/** 返场后替换原入场的站姿步骤至少停留这么久，手稿与灰烟看得清 */
const BACK_STEP_MIN_MS = 1600;

/** 原脚本以 fall-roll 入场开头时，返场之后换成的站姿 */
const BACK_STATE: Partial<Record<FishState, FishState>> = {
  'fish.entrance_manuscript': 'fish.back_manuscript',
  'fish.entrance_empty_handed': 'fish.back_empty_handed',
};

/** 纯函数：只依赖事件类型、是否带开场与是否带返场（design：Character_State_Machine）。 */
export function scriptFor(
  record: ArchiveRecord,
  opts: { withIntro: boolean; withReturn?: ExcursionReturnKind; claudeVerified?: boolean },
): PerformanceScript {
  const type = record.event.type;
  const spec = specFor(type);
  const withReturn = opts.withReturn !== undefined && type !== 'system.disconnected' ? opts.withReturn : undefined;
  const addIntro = withReturn === undefined && opts.withIntro && !spec.startsWithEntrance && type !== 'system.disconnected';
  const steps: PerformanceStep[] = [];
  let offset: number;
  let natural: number;
  if (withReturn !== undefined) {
    steps.push(fish(0, RETURN_MS, 'fish.chimney_return'));
    // 原脚本自带入场：返场已经把她送回来了，入场那段（INTRO_MS）不再演，后续一并前移
    offset = spec.startsWithEntrance ? RETURN_MS - INTRO_MS : RETURN_MS;
    natural = spec.startsWithEntrance
      ? RETURN_MS + Math.max(BACK_STEP_MIN_MS, spec.natural - INTRO_MS)
      : RETURN_MS + spec.natural;
  } else {
    offset = addIntro ? INTRO_MS : 0;
    natural = spec.natural + offset;
    if (addIntro) steps.push(fish(0, INTRO_MS, 'fish.batch_entrance', 'bubble.batch_entrance'));
  }
  for (const s of spec.steps) {
    if (s.character === 'claude' && !opts.claudeVerified) continue;
    const back = withReturn !== undefined && s.character === 'fish' ? BACK_STATE[s.pose.state as FishState] : undefined;
    if (back) {
      steps.push({
        ...s,
        atMs: RETURN_MS,
        durationMs: Math.max(BACK_STEP_MIN_MS, s.durationMs - INTRO_MS),
        pose: { ...s.pose, state: back },
      });
    } else {
      steps.push({ ...s, atMs: s.atMs + offset });
    }
  }
  return {
    eventType: type,
    steps,
    effects: spec.effects.map((e) => ({ ...e, atMs: e.atMs + offset })),
    propMotions: spec.propMotions.map((p) => ({ ...p, atMs: p.atMs + offset })),
    naturalDurationMs: natural,
    burn: type === 'review.rejected',
    withIntro: withReturn !== undefined ? false : opts.withIntro,
    ...(withReturn !== undefined ? { withReturn } : {}),
  };
}

/** 事件专属步骤（不含批次开场与屋顶返场），供"诚实区分"检查使用。 */
export function eventSteps(script: PerformanceScript): PerformanceStep[] {
  return script.steps.filter((s) => s.pose.state !== 'fish.batch_entrance' && s.pose.state !== 'fish.chimney_return');
}

/** 演出结束后的角色板：每个角色取脚本中最后一步的姿态，未涉及的角色保持原姿态。 */
export function applyScript(board: CharacterBoard, script: PerformanceScript): CharacterBoard {
  const next: Record<StagedCharacter, CharacterPose> = { ...board };
  for (const s of [...script.steps].sort((a, b) => a.atMs - b.atMs)) next[s.character] = s.pose;
  return next as unknown as CharacterBoard;
}

/** 演出进行到 elapsed 毫秒时的角色板。 */
export function poseAt(boardBefore: CharacterBoard, script: PerformanceScript, elapsedMs: number): CharacterBoard {
  const next: Record<StagedCharacter, CharacterPose> = { ...boardBefore };
  for (const s of [...script.steps].sort((a, b) => a.atMs - b.atMs)) {
    if (s.atMs <= elapsedMs) next[s.character] = s.pose;
  }
  return next as unknown as CharacterBoard;
}

/** 某角色当前步骤开始以来的毫秒数（用于帧序列与 CSS 动作的时间轴）；不在本次演出中则为 null。 */
export function stepElapsed(script: PerformanceScript, character: StagedCharacter, elapsedMs: number): number | null {
  let start: number | null = null;
  for (const s of script.steps) {
    if (s.character === character && s.atMs <= elapsedMs && (start === null || s.atMs > start)) start = s.atMs;
  }
  return start === null ? null : elapsedMs - start;
}

export function activeEffects(script: PerformanceScript, elapsedMs: number): PerformanceEffect[] {
  return script.effects.filter((e) => e.atMs <= elapsedMs && elapsedMs < e.atMs + e.durationMs);
}

export function activePropMotions(script: PerformanceScript, elapsedMs: number): PropMotion[] {
  return script.propMotions.filter((p) => p.atMs <= elapsedMs && elapsedMs < p.atMs + p.durationMs);
}
