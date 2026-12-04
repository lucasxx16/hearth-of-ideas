import { useLayoutEffect, useRef } from 'react';
import { ROOM_H, ROOM_W, polygonToClipPath, type RoomPolygon } from '../../assets/layout';
import { resolveSceneLayer } from '../../assets/resolve';
import type { SceneLayerSlot } from '../../assets/state-bindings';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssets } from '../../react/assets-context';

const decodedBaseCache = new Map<string, HTMLImageElement>();
const decodedBasePromises = new Map<string, Promise<HTMLImageElement>>();

/** 将房间底图解码并常驻内存，切换底图时直接同步绘制到画布，彻底杜绝 Chrome 切换 img src 闪烁或露出破损图标。 */
export function preloadBaseImage(url: string): Promise<HTMLImageElement> {
  const cached = decodedBaseCache.get(url);
  if (cached) return Promise.resolve(cached);
  const inflight = decodedBasePromises.get(url);
  if (inflight) return inflight;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  const p = img.decode().then(
    () => {
      decodedBaseCache.set(url, img);
      return img;
    },
    (err) => {
      decodedBasePromises.delete(url);
      throw err;
    },
  );
  decodedBasePromises.set(url, p);
  return p;
}

export function isBaseImageDecoded(url: string): boolean {
  return decodedBaseCache.has(url);
}

/**
 * 底图或场景背景占位（Requirement 1.8、2.7）。
 * 正常态由固定 1672×941 单画布从内存常驻位图绘制：
 * - 三张档案室底图严格互斥（同一时刻只绘制一张）；
 * - 目标底图未就绪或网络异常时保留画布上一帧（或回退到 fallbackUrl），绝不黑屏或显示破图图标。
 */
export function BaseLayer(props: { slot: SceneLayerSlot; fallbackUrl?: string }) {
  const { lookup, validity } = useAssets([props.slot.sourceId]);
  const { t } = useI18n();
  const r = resolveSceneLayer(props.slot, lookup, validity);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintedUrlRef = useRef<string | null>(null);

  const targetUrl = r.kind === 'image' ? r.url : r.kind === 'loading' ? props.fallbackUrl ?? null : null;

  useLayoutEffect(() => {
    if (!targetUrl) return;
    let cancelled = false;

    const paint = (img: HTMLImageElement, url: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, ROOM_W, ROOM_H);
      paintedUrlRef.current = url;
    };

    const cached = decodedBaseCache.get(targetUrl);
    if (cached) {
      paint(cached, targetUrl);
      return;
    }

    // 尚未解码完成前，若画布还未画过任何图则先用内存里的 fallbackUrl 托底；若画布已有图则保持当前画面不清空
    if (!paintedUrlRef.current && props.fallbackUrl) {
      const fb = decodedBaseCache.get(props.fallbackUrl);
      if (fb) {
        paint(fb, props.fallbackUrl);
      } else {
        void preloadBaseImage(props.fallbackUrl)
          .then((img) => {
            if (!cancelled && !paintedUrlRef.current) paint(img, props.fallbackUrl as string);
          })
          .catch(() => undefined);
      }
    }

    void preloadBaseImage(targetUrl)
      .then((img) => {
        if (!cancelled) paint(img, targetUrl);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [targetUrl, props.fallbackUrl]);

  if (r.kind === 'image' || (r.kind === 'loading' && props.fallbackUrl)) {
    return (
      <canvas
        ref={canvasRef}
        width={ROOM_W}
        height={ROOM_H}
        data-base-url={targetUrl ?? ''}
        className="pointer-events-none absolute inset-0 select-none bg-[#1b110b]"
        style={{ width: ROOM_W, height: ROOM_H, zIndex: 0 }}
      />
    );
  }
  if (r.kind === 'loading') return <div className="absolute inset-0 bg-[#1b110b]" style={{ zIndex: 0 }} />;
  return (
    <div
      role="img"
      aria-label={`${t('ph.pose')} ${props.slot.slotId}`}
      data-placeholder="scene"
      className="absolute inset-6 flex flex-col items-center justify-center rounded-3xl border-4 border-dashed border-[#e9cf98]/70 bg-[#1f140c] text-center text-[#f3e4c4]"
      style={{ zIndex: 0 }}
    >
      <div className="text-[40px] font-bold">{t('ph.pose')}</div>
      <div className="mt-2 text-[26px]">
        {t('ph.scene')}：{t(`scene.${props.slot.scene}`)} · {t('ph.layer')}：{t(`layer.${props.slot.layerName}`)}
      </div>
      <div className="mt-1 font-mono text-[20px] opacity-80">{props.slot.slotId}</div>
    </div>
  );
}

/**
 * 前景遮挡层：同一张底图 + clip-path 多边形重绘，不新增像素；与底图之间不做视差（design D6）。
 * 底图不可用时不渲染（不会用别的图冒充）。
 */
export function OccluderLayer(props: { slot: SceneLayerSlot; polygon: RoomPolygon; id: string; zIndex: number }) {
  const { lookup, validity } = useAssets([props.slot.sourceId]);
  const r = resolveSceneLayer(props.slot, lookup, validity);
  if (r.kind !== 'image') return null;
  return (
    <img
      src={r.url}
      alt=""
      aria-hidden
      draggable={false}
      data-occluder={props.id}
      className="pointer-events-none absolute inset-0 select-none"
      style={{ width: ROOM_W, height: ROOM_H, clipPath: polygonToClipPath(props.polygon), zIndex: props.zIndex }}
    />
  );
}
