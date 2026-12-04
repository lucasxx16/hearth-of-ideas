import { useEffect, useRef, useState } from 'react';
import { ARCHIVE } from '../../assets/layout';
import { SCROLL_RETURN_VIDEO_URL, SCROLL_RETURN_WATCHDOG_MS } from '../../engine/characters/dragon';
import { Z } from './characters';

export interface DragonScrollReturnOverlayProps {
  active: boolean;
  token: number;
  baseReady: boolean;
  onVisualReadyChange(ready: boolean): void;
  onComplete(token: number): void;
  onError(token: number): void;
}

/**
 * 档案室左卷轴筐「小肥龙放回闭合卷轴 + 空爪收回」透明叠层：
 * - 单一等比变换 (scale=0.75, x=440, y=260, 960×540) 像素级衔接 read 末帧 140 与 wake 第 46 帧；
 * - 配套 archive-no-left-basket.png 避免双左筐，播完无缝切回 archive.png + wake 第 46 帧且保留已放回的卷轴；
 * - 播放失败或 7.5s watchdog 超时立即回退到 settled，绝不卡死。
 */
export function DragonScrollReturnOverlay(props: DragonScrollReturnOverlayProps) {
  const { active, token, baseReady, onVisualReadyChange, onComplete, onError } = props;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [readyToken, setReadyToken] = useState<number | null>(null);

  const videoReady = active && readyToken === token;

  useEffect(() => {
    onVisualReadyChange(videoReady);
    return () => {
      if (!active) onVisualReadyChange(false);
    };
  }, [videoReady, active, onVisualReadyChange]);

  useEffect(() => {
    if (!active) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    const watchdog = window.setTimeout(() => {
      if (!cancelled) onError(token);
    }, SCROLL_RETURN_WATCHDOG_MS);

    if (video.readyState >= 2) {
      setReadyToken(token);
    }
    video.currentTime = 0;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!cancelled) onError(token);
      });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      try {
        video.pause();
      } catch {
        // ignore pause errors in test environments
      }
    };
  }, [active, token, onError]);

  if (!active) return null;

  return (
    <div
      className="pointer-events-none absolute select-none"
      style={{
        left: ARCHIVE.scrollReturnOverlay.x,
        top: ARCHIVE.scrollReturnOverlay.y,
        width: ARCHIVE.scrollReturnOverlay.w,
        height: ARCHIVE.scrollReturnOverlay.h,
        zIndex: Z.characters + 1,
        opacity: baseReady && videoReady ? 1 : 0,
      }}
      data-dragon-scroll-return="returning"
      aria-hidden="true"
    >
      <video
        key={`scroll-return-${token}`}
        ref={videoRef}
        src={SCROLL_RETURN_VIDEO_URL}
        muted
        playsInline
        preload="auto"
        className="absolute inset-0 h-full w-full object-contain"
        data-scroll-return-video
        onLoadedData={() => setReadyToken(token)}
        onCanPlay={() => setReadyToken(token)}
        onPlaying={() => setReadyToken(token)}
        onEnded={() => onComplete(token)}
        onError={() => onError(token)}
      />
    </div>
  );
}
