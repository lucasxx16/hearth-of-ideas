/** Visual eligibility only. This never establishes a source or changes the route. */
export const SCENERY_PLATFORMS = ['github', 'reddit', 'x'] as const;
export type SceneryPlatform = (typeof SCENERY_PLATFORMS)[number];
export type RooftopTheme = 'hearth-night' | 'rainworks' | 'windmeadow' | 'eden-orbit';

export function sceneryPlatforms(value: unknown): SceneryPlatform[] {
  if (!Array.isArray(value)) return [];
  // Canonical order means upstream selection order or duplicate names cannot bias the pool.
  const found = new Set(value.slice(0, 32).flatMap((v: unknown) =>
    typeof v === 'string' ? [v.trim().toLowerCase().replace(/^twitter$/, 'x')] : [],
  ));
  return SCENERY_PLATFORMS.filter((p) => found.has(p));
}

export function chooseRooftopTheme(selected: unknown, excursionId: number): RooftopTheme {
  const pool = sceneryPlatforms(selected).map((p): RooftopTheme => p === 'github' ? 'rainworks' : p === 'reddit' ? 'windmeadow' : 'eden-orbit');
  if (!pool.length) return 'hearth-night';
  // The engine calls this once when a trip starts. When both are eligible, rotate instead
  // of redrawing a random choice on camera updates, focus toggles, or terminal events.
  return pool[Math.abs(Math.trunc(excursionId - 1)) % pool.length] ?? 'hearth-night';
}
