import type { PomodoroMode, PomodoroState } from './types';

export const DURATION_MS = {
  focus: 25 * 60_000,
  short_break: 5 * 60_000,
  long_break: 15 * 60_000,
} as const;

const MODES: readonly PomodoroMode[] = ['focus', 'short_break', 'long_break', 'idle'];

export function isReleasePhase(mode: PomodoroMode): boolean {
  return mode !== 'focus';
}

/** 10.9：从完整时长开始；Idle 不带 endsAt。 */
export function selectMode(mode: PomodoroMode, now: number): PomodoroState {
  if (mode === 'idle') return { mode: 'idle' };
  return { mode, endsAt: now + DURATION_MS[mode] };
}

/** 10.3、10.4：到期时转换，以当前时刻为新阶段起点。 */
export function tick(
  state: PomodoroState,
  now: number,
): { state: PomodoroState; transition?: { from: PomodoroMode; to: PomodoroMode } } {
  if (state.mode === 'idle' || state.endsAt === undefined || now < state.endsAt) return { state };
  if (state.mode === 'focus') {
    return { state: selectMode('short_break', now), transition: { from: 'focus', to: 'short_break' } };
  }
  return { state: { mode: 'idle' }, transition: { from: state.mode, to: 'idle' } };
}

/** ceil((endsAt - now) / 1000)，下限 0；Idle 为 null。 */
export function remainingSeconds(state: PomodoroState, now: number): number | null {
  if (state.mode === 'idle' || state.endsAt === undefined) return null;
  return Math.max(0, Math.ceil((state.endsAt - now) / 1000));
}

export function formatMmSs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function pomodoroToJson(state: PomodoroState): { mode: PomodoroMode; endsAt?: number } {
  return state.mode === 'idle' ? { mode: 'idle' } : { mode: state.mode, endsAt: state.endsAt };
}

/**
 * 10.6、10.7、10.11：
 * Focus 未过期 → 恢复；Focus 已过期 → Short_Break 从 05:00 开始且视为从 Focus 进入 Release_Phase；
 * 休息未过期 → 恢复；休息已过期、Idle、损坏或缺失 → Idle。
 */
export function restorePomodoro(
  stored: unknown,
  now: number,
): { state: PomodoroState; releaseOnBoot: boolean } {
  const idle = { state: { mode: 'idle' } as PomodoroState, releaseOnBoot: false };
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return idle;
  const mode = (stored as { mode?: unknown }).mode;
  const endsAt = (stored as { endsAt?: unknown }).endsAt;
  if (typeof mode !== 'string' || !(MODES as readonly string[]).includes(mode)) return idle;
  if (mode === 'idle') return idle;
  if (typeof endsAt !== 'number' || !Number.isFinite(endsAt)) return idle;
  const m = mode as Exclude<PomodoroMode, 'idle'>;
  // 记录的结束时间远超该模式时长（时钟回拨或篡改）视为损坏
  if (endsAt - now > DURATION_MS[m]) return idle;
  if (now < endsAt) return { state: { mode: m, endsAt }, releaseOnBoot: false };
  if (m === 'focus') return { state: selectMode('short_break', now), releaseOnBoot: true };
  return idle;
}
