import { useState } from 'react';
import { ARCHIVE, HOTSPOTS, IMP_BOX, OCCLUDERS, ROOM_POINTS, polygonToClipPath, type RoomBox, type RoomPolygon } from '../../assets/layout';
import { STATE_BINDINGS } from '../../assets/state-bindings';
import type { SceneId } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';

// 仅开发模式且 URL 含 ?calibrate=1 时挂载。参考关键帧只经开发服务器的 /__calibration__/ 提供，不进入构建产物。

function Box(props: { b: RoomBox; color: string; label: string }) {
  return (
    <div className="pointer-events-none absolute border-2" style={{ left: props.b.x, top: props.b.y, width: props.b.w, height: props.b.h, borderColor: props.color }}>
      <span className="absolute left-0 top-0 bg-black/70 px-1 font-mono text-[11px]" style={{ color: props.color }}>
        {props.label}
      </span>
    </div>
  );
}

function Poly(props: { poly: RoomPolygon; color: string }) {
  return <div className="pointer-events-none absolute inset-0" style={{ clipPath: polygonToClipPath(props.poly), background: props.color }} />;
}

export function CalibrationOverlay(props: { scene: SceneId; showReference: boolean }) {
  const { t } = useI18n();
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const mainChars = STATE_BINDINGS.filter((b) => b.character !== 'dragon' && !b.reserved);
  const archiveChars = STATE_BINDINGS.filter((b) => b.character === 'dragon');
  return (
    <div
      className="absolute inset-0"
      style={{ zIndex: 200 }}
      onPointerMove={(e) => {
        const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
        setPt({ x: Math.round(((e.clientX - r.left) / r.width) * 1672), y: Math.round(((e.clientY - r.top) / r.height) * 941) });
      }}
      onPointerLeave={() => setPt(null)}
    >
      <div className="pointer-events-none absolute inset-0">
        {props.scene === 'main' ? (
          <>
            <Poly poly={OCCLUDERS.fireplaceFrame} color="rgba(0,180,255,0.18)" />
            <Poly poly={OCCLUDERS.chairFront} color="rgba(0,180,255,0.18)" />
            {Object.entries(HOTSPOTS)
              .filter(([k]) => ['archiveEntrance', 'deskManuscript', 'bookshelf'].includes(k))
              .map(([k, b]) => (
                <Box key={k} b={b} color="#7CFC00" label={k} />
              ))}
            <Box b={IMP_BOX} color="#ff6bd6" label="IMP_BOX" />
            {mainChars.map((b) => (
              <Box key={b.slotId} b={b.box} color="#ffd24d" label={b.slotId} />
            ))}
            {Object.entries(ROOM_POINTS).map(([k, p]) => (
              <span key={k} className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" style={{ left: p.x, top: p.y }} title={k} />
            ))}
          </>
        ) : (
          <>
            {(['archiveReturn', 'leftBasket', 'rightBasket', 'chest'] as const).map((k) => (
              <Box key={k} b={HOTSPOTS[k]} color="#7CFC00" label={k} />
            ))}
            <Box b={ARCHIVE.scrollOverlay} color="#00e5ff" label="pull/read overlay (530,352)" />
            {archiveChars.map((b) => (
              <Box key={b.slotId} b={b.box} color="#ffd24d" label={b.slotId} />
            ))}
            {props.showReference && (
              <img
                src="/__calibration__/dragon-motion-samples/pull/frame_0000.png"
                alt=""
                className="absolute opacity-50"
                style={{ left: ARCHIVE.scrollOverlay.x, top: ARCHIVE.scrollOverlay.y, width: ARCHIVE.scrollOverlay.w, height: ARCHIVE.scrollOverlay.h }}
              />
            )}
          </>
        )}
      </div>
      <div className="pointer-events-none absolute right-2 top-2 rounded bg-black/80 px-3 py-1 font-mono text-[18px] text-lime-300">
        {t('calib.title')} · {t('calib.pointer')}: {pt ? `${pt.x}, ${pt.y}` : '—'}
      </div>
    </div>
  );
}
