const plates = {
  'slot.scene.archive.base': '/assets/rooms/archive.png',
  'slot.scene.archive.base-no-left-basket': '/assets/rooms/archive-no-left-basket.png',
  'slot.scene.archive.base-no-chest': '/assets/rooms/archive-no-chest.png',
} as const;
export type Plate = keyof typeof plates;
export function plateURL(plate: Plate): string { return plates[plate] ?? plates['slot.scene.archive.base']; }

export type Hotspot = { left: number; top: number; right: number; bottom: number };

export function clipped(r: Hotspot, clip: Hotspot): Hotspot | null {
  const result = { left: Math.max(r.left, clip.left), top: Math.max(r.top, clip.top),
    right: Math.min(r.right, clip.right), bottom: Math.min(r.bottom, clip.bottom) };
  return result.left < result.right && result.top < result.bottom ? result : null;
}
export function collectHotspots(root: HTMLElement, selector = 'button:not(:disabled), a[href], [data-desktop-scroll], [data-archive-catalog] .overflow-y-auto', excludeChest = false): Hotspot[] {
  const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).flatMap(node => {
    if (excludeChest && node.dataset.hotspot === 'chest') return [];
    const s = getComputedStyle(node);
    if (s.visibility !== 'visible' || s.display === 'none' || s.pointerEvents === 'none') return [];
    let r = clipped(node.getBoundingClientRect(), viewport);
    let parent = node.parentElement;
    while (r && parent && parent !== root) {
      const style = getComputedStyle(parent);
      if (/(hidden|auto|clip|scroll)/.test(style.overflow)) r = clipped(r, parent.getBoundingClientRect());
      parent = parent.parentElement;
    }
    return r ? [r] : [];
  }).slice(0, 160);
}
