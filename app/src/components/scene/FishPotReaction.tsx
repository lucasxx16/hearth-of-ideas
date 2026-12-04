import { useEffect, useState } from 'react';
import { FISH_IDLE_ANCHOR } from '../../assets/layout';
import type { EventType } from '../../engine/types';
import { Z } from './characters';

const CEL = { w: 272, h: 304, columns: 8, rows: 4 } as const;
const PER_SHEET = CEL.columns * CEL.rows;
const FRAME_COUNT = 62;
const FOOT = { x: 136, y: 265 };
const SCALE = 230 / 196;
const SOURCES = [0, 1].map(n => './assets/characters/small-fish/pot-reaction/sheet-' + n + '.webp');
const held: HTMLImageElement[] = [];
let preload: Promise<number | null> | null = null;

function preloadAtlases() {
  return preload ??= Promise.all(SOURCES.map(src => {
    const image = new Image();
    image.src = src;
    return image.decode().then(() => {
      if (image.naturalWidth !== CEL.w * CEL.columns || image.naturalHeight !== CEL.h * CEL.rows)
        throw new Error('Unexpected pot reaction atlas dimensions');
      return image;
    });
  })).then(images => { held.push(...images); return Date.now(); }).catch(() => null);
}

export function useFishPotAtlas(enabled: boolean) {
  const [readyAt, setReadyAt] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void preloadAtlases().then(ready => { if (mounted) setReadyAt(ready); });
    return () => { mounted = false; };
  }, [enabled]);
  return readyAt;
}

export function isPotPerformance(type: EventType | undefined) {
  return type === 'research.progress' || type === 'review.revision_requested';
}

// Drive the one-shot against the director's clock, including buffered events.
// Clip has a deliberate fade to the original standing pose at both ends.
export function fishPotFrame(elapsedMs: number, durationMs: number) {
  const fraction = durationMs > 0 && Number.isFinite(elapsedMs) ? Math.max(0, Math.min(1, elapsedMs / durationMs)) : 0;
  return Math.min(FRAME_COUNT - 1, Math.floor(fraction * FRAME_COUNT));
}

export function FishPotReaction({ frame }: { frame: number }) {
  const sheet = Math.floor(frame / PER_SHEET);
  const cell = frame % PER_SHEET;
  const sx = (cell % CEL.columns) * CEL.w * SCALE;
  const sy = Math.floor(cell / CEL.columns) * CEL.h * SCALE;
  return <div aria-hidden="true" data-fish-pot-frame={frame} className="pointer-events-none absolute"
    style={{
      left: FISH_IDLE_ANCHOR.x - FOOT.x * SCALE,
      top: FISH_IDLE_ANCHOR.y - FOOT.y * SCALE,
      width: CEL.w * SCALE,
      height: CEL.h * SCALE,
      zIndex: Z.characters,
      backgroundImage: 'url(' + SOURCES[sheet] + ')',
      backgroundSize: CEL.w * CEL.columns * SCALE + 'px ' + CEL.h * CEL.rows * SCALE + 'px',
      backgroundPosition: '-' + sx + 'px -' + sy + 'px',
      backgroundRepeat: 'no-repeat',
    }} />;
}
