import type { SceneId } from '../types';
import type { DragonState } from './states';

/**
 * 档案室里龙的交互阶段，只存在于 UI 层（design：HUD 组件）。
 * - idle：刚进档案室，播 wake 0→46 醒来双爪搭窝沿；
 * - settled：左窝就位，停在 wake 第 46 帧（不重播入睡→醒来）；
 * - pulling：从左筐抽卷轴（pull 0→96）；
 * - reading：展开阅读（read 0→64）；
 * - holding：抽屉打开期间定格 read 第 64 帧；
 * - closing_scroll：关闭单份卷轴抽屉后合上卷轴（read 64→140）；
 * - returning_scroll：播透明 WebM 将闭合卷轴放回左筐并空爪收回（return.webm 96 帧）；
 * - rolling_right：从左窝翻滚到右箱窝准备开宝箱（roll-right.webm 97 帧）；
 * - rolling_left：从右箱窝翻滚回左窝准备查卷轴（roll-left.webm 97 帧）。
 */
export type ArchiveInteraction =
  | 'idle'
  | 'waking_for_scroll'
  | 'settled'
  | 'pulling'
  | 'reading'
  | 'holding'
  | 'closing_scroll'
  | 'returning_scroll'
  | 'rolling_right'
  | 'rolling_left';

export const SCROLL_RETURN_VIDEO_URL = '/assets/characters/dragon/scroll-return/return.webm';
export const SCROLL_RETURN_WATCHDOG_MS = 7500;

export const DRAGON_ROLL_VIDEO_URLS = {
  left: '/assets/characters/dragon/roll/roll-left.webm',
  right: '/assets/characters/dragon/roll/roll-right.webm',
} as const;
export const DRAGON_ROLL_WATCHDOG_MS = 7500;

export interface DragonPose {
  state: DragonState;
  zzz: boolean;
}

/**
 * 由场景与档案室交互派生，不经过 Director_Queue（Requirement 12.14）。
 * 长动作序列是否可播由素材层决定：runtime 导入并校验前显示动作占位徽标。
 */
export function dragonPose(scene: SceneId, ui: ArchiveInteraction): DragonPose {
  if (scene !== 'archive') return { state: 'dragon.doze', zzz: true };
  switch (ui) {
    case 'pulling':
      return { state: 'dragon.pull_scroll', zzz: false };
    case 'reading':
    case 'closing_scroll':
      return { state: 'dragon.read', zzz: false };
    case 'holding':
    case 'returning_scroll':
      return { state: 'dragon.read_hold', zzz: false };
    case 'idle':
      return { state: 'dragon.doze', zzz: false };
    case 'waking_for_scroll':
    case 'settled':
    case 'rolling_right':
    case 'rolling_left':
      return { state: 'dragon.awake', zzz: false };
  }
}
