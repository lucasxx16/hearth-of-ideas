import type { SceneId, SceneState } from './types';

export const INITIAL_SCENE: SceneState = { scene: 'main', transition: null };

/** 转场中或目标等于当前场景时原样返回（Requirement 1.5、1.6）。 */
export function requestScene(s: SceneState, to: SceneId, now: number, durationMs: number): SceneState {
  if (s.transition !== null) return s;
  if (s.scene === to) return s;
  return { scene: s.scene, transition: { from: s.scene, to, startedAt: now, durationMs } };
}

/** 转场结束时当前场景等于该次转场的目标。 */
export function completeTransition(s: SceneState): SceneState {
  if (s.transition === null) return s;
  return { scene: s.transition.to, transition: null };
}
