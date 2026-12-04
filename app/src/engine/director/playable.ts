import type { ConnectionMode, PomodoroMode, SceneState } from '../types';

export const DEFAULT_MIN_PERFORMANCE_MS = 2000;

/** Requirement 9.2：范围 [500, 10000] 之外（含 NaN、±Infinity、缺省）一律取 2000。 */
export function effectiveMinDuration(configured: number | undefined): number {
  if (typeof configured !== 'number' || !Number.isFinite(configured)) return DEFAULT_MIN_PERFORMANCE_MS;
  if (configured < 500 || configured > 10_000) return DEFAULT_MIN_PERFORMANCE_MS;
  return configured;
}

/**
 * Playable_State：连接模式非 null（IDLE · No source 恒为 false），当前场景为主客厅且不在转场中，
 * 且不处于"Focus + 静默开关开启"（design：Director_Queue；需求待同步调整第 h 项）。
 */
export function isPlayable(s: {
  scene: SceneState;
  pomodoroMode: PomodoroMode;
  focusQuiet: boolean;
  connectionMode: ConnectionMode | null;
}): boolean {
  if (s.connectionMode === null) return false;
  if (s.scene.scene !== 'main' || s.scene.transition !== null) return false;
  if (s.pomodoroMode === 'focus' && s.focusQuiet) return false;
  return true;
}
