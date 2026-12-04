export type SlotValidity = 'ok' | 'duplicate_id' | 'invalid_path';

/**
 * Requirement 2.8：所有共享同一 slotId 的条目都标为 duplicate_id；路径不以 public/assets/ 开头标为 invalid_path；
 * 每个问题挂载位只警告一次。
 */
export function validateManifest(
  slots: ReadonlyArray<{ slotId: string; path: string }>,
  warn: (message: string) => void = () => undefined,
): Map<string, SlotValidity> {
  const counts = new Map<string, number>();
  for (const s of slots) counts.set(s.slotId, (counts.get(s.slotId) ?? 0) + 1);
  const result = new Map<string, SlotValidity>();
  for (const s of slots) {
    if (result.has(s.slotId)) continue;
    if ((counts.get(s.slotId) ?? 0) > 1) result.set(s.slotId, 'duplicate_id');
    else if (!s.path.startsWith('public/assets/') || s.path.includes('..')) result.set(s.slotId, 'invalid_path');
    else result.set(s.slotId, 'ok');
  }
  for (const [slotId, v] of result) {
    if (v !== 'ok') warn(`[assets] slot ${slotId}: ${v === 'duplicate_id' ? '标识重复 / duplicate id' : '路径无效 / invalid path'}`);
  }
  return result;
}
