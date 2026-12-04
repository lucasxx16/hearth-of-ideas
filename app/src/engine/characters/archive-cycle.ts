export const ARCHIVE_CYCLE_ROOT = '/assets/characters/dragon/archive-cycle';

export interface ArchiveCycleAsset {
  frameCount: number;
  fps: number;
  x: number;
  y: number;
}

export function archiveCycleAsset(value: unknown): ArchiveCycleAsset | null {
  if (!value || typeof value !== 'object') return null;
  const { version, frameCount, fps, x, y, plate } = value as Record<string, unknown>;
  if (
    version !== 1 ||
    plate !== 'archive-static-basket' ||
    typeof frameCount !== 'number' ||
    !Number.isInteger(frameCount) ||
    frameCount < 2 ||
    frameCount > 420 ||
    typeof fps !== 'number' ||
    fps < 4 ||
    fps > 30 ||
    !Number.isFinite(fps) ||
    typeof x !== 'number' ||
    !Number.isInteger(x) ||
    x < 0 ||
    x >= 1672 ||
    typeof y !== 'number' ||
    !Number.isInteger(y) ||
    y < 0 ||
    y >= 941
  ) {
    return null;
  }
  return { frameCount, fps, x, y };
}

export function archiveCycleFrames(asset: ArchiveCycleAsset): string[] {
  return Array.from({ length: asset.frameCount }, (_, i) => `${ARCHIVE_CYCLE_ROOT}/frames/frame_${String(i).padStart(4, '0')}.png`);
}

// Unique transaction token; repeated opens and old completions cannot interrupt a newer cycle.
export type BedCycle = { serial: number; active: number | null };
export function startBedCycle(state: BedCycle): BedCycle {
  return state.active === null ? { serial: state.serial + 1, active: state.serial + 1 } : state;
}
export function finishBedCycle(state: BedCycle, id: number): BedCycle {
  return state.active === id ? { ...state, active: null } : state;
}
