export const DEFAULT_BACKOFF_SECONDS: readonly number[] = [5, 10, 20, 40, 60];

/** 0→5, 1→10, 2→20, 3→40, ≥4→60（Requirement 6.8）。 */
export function backoffDelaySeconds(failureIndex: number, sequence: readonly number[] = DEFAULT_BACKOFF_SECONDS): number {
  if (sequence.length === 0) return 60;
  const i = Math.min(Math.max(0, Math.floor(failureIndex)), sequence.length - 1);
  return sequence[i] as number;
}
