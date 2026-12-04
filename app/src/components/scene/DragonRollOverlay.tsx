import { useEffect, useRef, useState } from 'react';
import { ARCHIVE } from '../../assets/layout';
import { DRAGON_ROLL_VIDEO_URLS, DRAGON_ROLL_WATCHDOG_MS } from '../../engine/characters/dragon';
import { Z } from './characters';

export type RollDirection = 'left' | 'right';

export interface DragonRollOverlayProps {
  direction: RollDirection | null;
  token: number;
  onVisualReadyChange(ready: boolean): void;
  onComplete(token: number, direction: RollDirection): void;
  onError(token: number, direction: RollDirection): void;
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * 按左→右翻滚进度 p ∈ [0, 1] 计算画面位置与缩放：
 * 原片内小肥龙在左→右翻滚过程中自带镜头推进，因此用平滑幂曲线补偿缩放，
 * 让起点 (0.84) 精确对齐左窝 wake/归卷、中段滚球保持正常体型、终点 (0.63) 像素级对齐右侧宝箱睡龙。
 */
export function rollFrameBox(pRaw: number): { x: number; y: number; w: number; h: number; scale: number } {
  const p = Math.max(0, Math.min(1, pRaw));
  const { sourceW, sourceH, left, right } = ARCHIVE.rollOverlay;
  const u = 1 - Math.pow(1 - p, 2.2);
  const e = easeInOutQuad(p);
  const scale = left.scale + (right.scale - left.scale) * u;
  const x = left.x + (right.x - left.x) * (0.45 * e + 0.55 * u);
  const y = left.y + (right.y - left.y) * u;
  return { x, y, w: sourceW * scale, h: sourceH * scale, scale };
}

/**
 * 档案室小肥龙床上左右翻滚透明叠层：
 * - 向右滚（p: 0 → 1）：从左窝沿紫毯打滚到右箱窝准备开箱；
 * - 向左滚（p: 1 → 0）：从右箱窝沿紫毯打滚回左窝准备查卷轴；
 * - 首帧就绪后无缝接管并隐藏旧龙层，失败或 7.5s watchdog 超时立刻回退不卡死。
 */
export function DragonRollOverlay(props: DragonRollOverlayProps) {
  const { direction, token, onVisualReadyChange, onComplete, onError } = props;
  const active = direction !== null;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [readyToken, setReadyToken] = useState<number | null>(null);

  const videoReady = active && readyToken === token;

  useEffect(() => {
    onVisualReadyChange(videoReady);
    return () => {
      if (!active) onVisualReadyChange(false);
    };
  }, [videoReady, active, onVisualReadyChange]);

  useEffect(() => {
    if (!direction) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let rafId = 0;

    const applyProgress = (progress: number) => {
      const el = boxRef.current;
      if (!el) return;
      const p = direction === 'right' ? progress : 1 - progress;
      const b = rollFrameBox(p);
      el.style.left = `${b.x.toFixed(1)}px`;
      el.style.top = `${b.y.toFixed(1)}px`;
      el.style.width = `${b.w.toFixed(1)}px`;
      el.style.height = `${b.h.toFixed(1)}px`;
    };
    applyProgress(0);

    const tick = () => {
      if (cancelled) return;
      const v = videoRef.current;
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        applyProgress(v.currentTime / v.duration);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    const watchdog = window.setTimeout(() => {
      if (!cancelled) onError(token, direction);
    }, DRAGON_ROLL_WATCHDOG_MS);

    if (video.readyState >= 2) {
      setReadyToken(token);
    }
    video.currentTime = 0;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!cancelled) onError(token, direction);
      });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      if (rafId) window.cancelAnimationFrame(rafId);
      try {
        video.pause();
      } catch {
        // ignore pause errors in test environments
      }
    };
  }, [direction, token, onError]);

  if (!direction) return null;

  const initialBox = rollFrameBox(direction === 'right' ? 0 : 1);

  return (
    <div
      ref={boxRef}
      className="pointer-events-none absolute select-none"
      style={{
        left: initialBox.x,
        top: initialBox.y,
        width: initialBox.w,
        height: initialBox.h,
        zIndex: Z.characters + 1,
        opacity: videoReady ? 1 : 0,
      }}
      data-dragon-roll={direction}
      aria-hidden="true"
    >
      <video
        key={`roll-${direction}-${token}`}
        ref={videoRef}
        src={direction === 'right' ? DRAGON_ROLL_VIDEO_URLS.right : DRAGON_ROLL_VIDEO_URLS.left}
        muted
        playsInline
        preload="auto"
        className="absolute inset-0 h-full w-full object-contain"
        data-roll-video={direction}
        onLoadedData={() => setReadyToken(token)}
        onCanPlay={() => setReadyToken(token)}
        onPlaying={() => setReadyToken(token)}
        onEnded={() => onComplete(token, direction)}
        onError={() => onError(token, direction)}
      />
    </div>
  );
}
