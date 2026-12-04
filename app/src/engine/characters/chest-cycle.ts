/**
 * 档案室雕花宝箱（小肥龙＋宝箱联合透明层）状态机。
 * 纯函数 + 单调事务令牌，保证：
 * - 开箱到 3.875s（第 94 帧 @ 24fps）只弹一次收藏宝箱 UI；
 * - 播完后停在末帧（open_hold）静候阅读，退出单份 ProvenanceDrawer 不关箱；
 * - 关闭整个宝箱目录或切离宝箱视图才播一次关箱（closing），播完保持尾尖搭盖（closed_hold）；
 * - 重复点击不打断当前播放，切房间或旧视频回调按 token 严格丢弃；
 * - 加载/播放失败与 prefers-reduced-motion 均不阻断查档。
 */

export type ChestPhase = 'idle' | 'opening' | 'open_hold' | 'closing' | 'closed_hold';

export interface ChestCycleState {
  phase: ChestPhase;
  token: number;
  uiTriggered: boolean;
}

export const CHEST_INITIAL: ChestCycleState = {
  phase: 'idle',
  token: 0,
  uiTriggered: false,
};

/** 实测开箱盖到位时间：第 94 帧 @ 24fps */
export const CHEST_OPEN_UI_TRIGGER_SEC = 3.875;

/** 开/关箱视频最长安全兜底时间（避免解码卡死阻断查档） */
export const CHEST_PLAYBACK_WATCHDOG_MS = 8500;

export const CHEST_MEDIA_URLS = {
  openVideo: '/assets/characters/dragon/chest/open.webm',
  closeVideo: '/assets/characters/dragon/chest/close.webm',
  openEndImage: '/assets/characters/dragon/chest/open-end.png',
  closeEndImage: '/assets/characters/dragon/chest/close-end.png',
} as const;

export interface ChestOpenResult {
  state: ChestCycleState;
  /** 是否立即弹出宝箱目录（如 reduced-motion 或原本已在 open_hold） */
  openUiNow: boolean;
  /** 是否发起了新的状态切换 */
  changed: boolean;
}

export function requestOpenChest(state: ChestCycleState, opts: { reducedMotion: boolean }): ChestOpenResult {
  if (state.phase === 'opening' || state.phase === 'closing') {
    return { state, openUiNow: false, changed: false };
  }
  if (state.phase === 'open_hold') {
    return { state, openUiNow: true, changed: false };
  }
  const token = state.token + 1;
  if (opts.reducedMotion) {
    return {
      state: { phase: 'open_hold', token, uiTriggered: true },
      openUiNow: true,
      changed: true,
    };
  }
  return {
    state: { phase: 'opening', token, uiTriggered: false },
    openUiNow: false,
    changed: true,
  };
}

export function notifyChestOpenProgress(
  state: ChestCycleState,
  token: number,
  currentTimeSec: number,
): { state: ChestCycleState; shouldOpenUi: boolean } {
  if (state.phase !== 'opening' || state.token !== token || state.uiTriggered) {
    return { state, shouldOpenUi: false };
  }
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < CHEST_OPEN_UI_TRIGGER_SEC) {
    return { state, shouldOpenUi: false };
  }
  return {
    state: { ...state, uiTriggered: true },
    shouldOpenUi: true,
  };
}

export function notifyChestOpenEnded(
  state: ChestCycleState,
  token: number,
): { state: ChestCycleState; shouldOpenUi: boolean } {
  if (state.phase !== 'opening' || state.token !== token) {
    return { state, shouldOpenUi: false };
  }
  const shouldOpenUi = !state.uiTriggered;
  return {
    state: { phase: 'open_hold', token, uiTriggered: true },
    shouldOpenUi,
  };
}

export function requestCloseChest(state: ChestCycleState, opts: { reducedMotion: boolean }): ChestCycleState {
  if (state.phase === 'open_hold') {
    const token = state.token + 1;
    return opts.reducedMotion
      ? { phase: 'closed_hold', token, uiTriggered: false }
      : { phase: 'closing', token, uiTriggered: false };
  }
  if (state.phase === 'opening') {
    return { phase: 'idle', token: state.token + 1, uiTriggered: false };
  }
  return state;
}

export function notifyChestCloseEnded(state: ChestCycleState, token: number): ChestCycleState {
  if (state.phase !== 'closing' || state.token !== token) return state;
  return { phase: 'closed_hold', token, uiTriggered: false };
}

export function notifyChestMediaError(
  state: ChestCycleState,
  token: number,
): { state: ChestCycleState; openUiNow: boolean } {
  if (state.token !== token) return { state, openUiNow: false };
  if (state.phase === 'opening') {
    return {
      state: { phase: 'idle', token: state.token + 1, uiTriggered: true },
      openUiNow: !state.uiTriggered,
    };
  }
  if (state.phase === 'closing') {
    return {
      state: { phase: 'idle', token: state.token + 1, uiTriggered: false },
      openUiNow: false,
    };
  }
  return { state, openUiNow: false };
}

/** 归卷并向右滚回右床后直接进入右床闭箱睡姿定格（尾尖搭盖）。 */
export function settleChestSleeping(state: ChestCycleState): ChestCycleState {
  return { phase: 'closed_hold', token: state.token + 1, uiTriggered: false };
}

/** 切换到左卷轴筐交互时释放宝箱叠层，避免与去左筐底图冲突。 */
export function releaseChestToScroll(state: ChestCycleState): ChestCycleState {
  if (state.phase === 'idle') return state;
  return { phase: 'idle', token: state.token + 1, uiTriggered: false };
}

/** 离开档案室或重置 UI 时中止一切进行中的宝箱动画。 */
export function resetChestCycle(state: ChestCycleState): ChestCycleState {
  return { phase: 'idle', token: state.token + 1, uiTriggered: false };
}
