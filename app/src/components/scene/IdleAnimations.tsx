import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import './dragon-idle.css';

const motionQuery = '(prefers-reduced-motion: reduce)';
function subscribeMotion(fn: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener('change', fn);
  document.addEventListener('visibilitychange', fn);
  return () => {
    media.removeEventListener('change', fn);
    document.removeEventListener('visibilitychange', fn);
  };
}
function canAnimate() {
  return document.visibilityState !== 'hidden' && !window.matchMedia(motionQuery).matches;
}
const noMotion = () => false;
export function useIdleMotion(blocked: boolean) {
  const usable = useSyncExternalStore(subscribeMotion, canAnimate, noMotion);
  return usable && !blocked;
}

export function GrokIdleLoop({ onReady, ready }: { onReady(ready: boolean): void; ready: boolean }) {
  // The first moving frame and fallback use the same baked cushion and pose.
  // Video is unmounted when quiet. A decode failure leaves the fallback intact.
  const failed = useRef(false);
  useEffect(() => {
    failed.current = false;
    return () => onReady(false);
  }, [onReady]);
  return (
    <video data-idle-animation="grok" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ objectFit: 'fill', visibility: ready ? 'visible' : 'hidden' }}
      src="/assets/characters/grok/idle-loop.webm" autoPlay loop muted playsInline disablePictureInPicture
      onPlaying={() => { if (!failed.current) onReady(true); }}
      onError={() => { failed.current = true; onReady(false); }}
    />
  );
}

export function GrokClickStar({ onReady, onDone }: { onReady(ready: boolean): void; onDone(): void }) {
  return <video data-click-animation="grok" aria-hidden className="pointer-events-none absolute max-w-none"
    style={{ left: -42/530*100+'%', top: 0, width: 780/530*100+'%', height: 720/715*100+'%', objectFit: 'fill' }}
    src="./assets/characters/grok/click-star.webm" autoPlay muted playsInline disablePictureInPicture
    onPlaying={()=>onReady(true)} onEnded={onDone} onError={onDone} />;
}

export const DRAGON_FIRST_IDLE_MS = 8500;
const DRAGON_REPEAT_IDLE_MS = 48_000;

export function DragonIdleFire({ side }: { side: 'left' | 'right' | null }) {
  const [playing, setPlaying] = useState<typeof side>(null);

  useEffect(() => {
    setPlaying(null);
    if (!side) return;
    let end: number | undefined;
    let start: number;
    function cycle(delay: number) {
      start = window.setTimeout(() => {
        setPlaying(side);
        end = window.setTimeout(() => {
          setPlaying(null);
          cycle(DRAGON_REPEAT_IDLE_MS + Math.floor(Math.random() * 25_000));
        }, 3100);
      }, delay);
    }
    cycle(DRAGON_FIRST_IDLE_MS + Math.floor(Math.random() * 3000));
    return () => {
      window.clearTimeout(start);
      if (end !== undefined) window.clearTimeout(end);
    };
  }, [side]);

  if (!side || side !== playing) return null;
  const anchor = side === 'left' ? { left: 740, top: 571 } : { left: 1190, top: 566 };
  return (
    <div data-idle-animation="dragon-fire" data-idle-side={side} aria-hidden
      className="pointer-events-none absolute" style={{ ...anchor, zIndex: 44 }}>
      <svg width="28" height="24" viewBox="0 0 28 24" className="dragon-idle-flame">
        <path fill="#ce6247" d="M27 15C19 14 22 1 10 2c1 3-1 5-6 6l2 3-5 4c5 7 13 9 20 5Z"/>
        <path fill="#ffdc85" d="M26 16C19 14 19 8 12 7l1 5-7 3c4 5 11 6 20 1Z"/>
      </svg>
      <svg width="72" height="54" viewBox="0 0 72 54" className="dragon-idle-ring">
        <path fill="none" stroke="#80729e" strokeWidth="6" opacity=".62"
          d="M9 26c1-12 14-19 30-18 15 1 26 9 25 20-1 12-14 18-29 18C20 46 8 37 9 26Z"/>
        <path fill="none" stroke="#e7ddf8" strokeWidth="4" strokeLinecap="round"
          d="M9 26c1-12 14-19 30-18 15 1 26 9 25 20-1 12-14 18-29 18C20 46 8 37 9 26Z"/>
        <path fill="none" stroke="#fff4ec" strokeWidth="2" strokeLinecap="round" d="M13 21c4-6 11-9 18-10m16 32 7-3"/>
      </svg>
    </div>
  );
}
