import { useEffect, useRef, useState } from 'react';
import { ARCHIVE } from '../../assets/layout';
import {
  CHEST_MEDIA_URLS,
  CHEST_PLAYBACK_WATCHDOG_MS,
  type ChestCycleState,
} from '../../engine/characters/chest-cycle';
import { Z } from './characters';

export interface DragonChestOverlayProps {
  chest: ChestCycleState;
  baseReady: boolean;
  onOpenProgress(token: number, currentTimeSec: number): void;
  onOpenEnded(token: number): void;
  onCloseEnded(token: number): void;
  onMediaError(token: number): void;
}

/**
 * 档案室雕花宝箱「小肥龙＋宝箱」联合透明层：
 * - 单一等比变换 (scale=0.499, x=966, y=433, 639×359) 同时对齐闭箱箱脚/锁扣与睡窝上的小肥龙；
 * - 透明 VP9 WebM 播放 + 末帧 PNG 双缓冲无缝衔接，杜绝黑框、双影、闪帧与尾巴跳动；
 * - 视频就绪前不通知切换去箱底图，播放失败或超时立刻回退且不阻断查档。
 */
export function DragonChestOverlay(props: DragonChestOverlayProps) {
  const { chest, baseReady, onOpenProgress, onOpenEnded, onCloseEnded, onMediaError } = props;
  const { phase, token } = chest;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReadyToken, setVideoReadyToken] = useState<number | null>(null);

  const videoReady = videoReadyToken === token;
  useEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let rafId = 0;

    const watchdog = window.setTimeout(() => {
      if (!cancelled) onMediaError(token);
    }, CHEST_PLAYBACK_WATCHDOG_MS);

    const tick = () => {
      if (cancelled) return;
      if (phase === 'opening' && videoRef.current) {
        onOpenProgress(token, videoRef.current.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    if (phase === 'opening') {
      rafId = window.requestAnimationFrame(tick);
    }

    if (video.readyState >= 2) {
      setVideoReadyToken(token);
    }
    video.currentTime = 0;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!cancelled) onMediaError(token);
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
  }, [phase, token, onOpenProgress, onMediaError]);

  if (phase === 'idle') return null;

  const boxStyle: React.CSSProperties = {
    left: ARCHIVE.chestOverlay.x,
    top: ARCHIVE.chestOverlay.y,
    width: ARCHIVE.chestOverlay.w,
    height: ARCHIVE.chestOverlay.h,
    zIndex: Z.characters,
    opacity: baseReady ? 1 : 0,
  };

  const showOpenEndUnderlay = phase === 'open_hold' || (phase === 'closing' && !videoReady);
  const showCloseEndUnderlay = phase === 'closed_hold' || (phase === 'opening' && !videoReady);

  return (
    <div
      className="pointer-events-none absolute select-none"
      style={boxStyle}
      data-dragon-chest-overlay={phase}
      data-chest-token={token}
      aria-hidden="true"
    >
      {showOpenEndUnderlay && (
        <img
          src={CHEST_MEDIA_URLS.openEndImage}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain"
          data-chest-frame="open-end"
        />
      )}
      {showCloseEndUnderlay && (
        <img
          src={CHEST_MEDIA_URLS.closeEndImage}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain"
          data-chest-frame="close-end"
        />
      )}
      {(phase === 'opening' || phase === 'closing') && (
        <video
          key={`${phase}-${token}`}
          ref={videoRef}
          src={phase === 'opening' ? CHEST_MEDIA_URLS.openVideo : CHEST_MEDIA_URLS.closeVideo}
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 h-full w-full object-contain"
          style={{ opacity: videoReady ? 1 : 0 }}
          data-chest-video={phase}
          onLoadedData={() => setVideoReadyToken(token)}
          onCanPlay={() => setVideoReadyToken(token)}
          onPlaying={() => setVideoReadyToken(token)}
          onTimeUpdate={(e) => {
            if (phase === 'opening') {
              onOpenProgress(token, e.currentTarget.currentTime);
            }
          }}
          onEnded={() => {
            if (phase === 'opening') onOpenEnded(token);
            else if (phase === 'closing') onCloseEnded(token);
          }}
          onError={() => onMediaError(token)}
        />
      )}
    </div>
  );
}
