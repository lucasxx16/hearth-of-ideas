// 主厅烟囱返场的绘制（rooftop-run-chimney-return Requirement 5.5、5.6）。
// 房间内（随镜头一起旋转）：小肥鱼、铛的闪圈、尘土、炉口喷灰；屏幕空间（不旋转）：夜空底、速度线、"铛！"字、黑幕。
import type { ReactNode } from 'react';
import { FISH_FALL_ROLL, FISH_TAP_PEACE, ROOM_H, ROOM_W, type RoomPoint } from '../../assets/layout';
import { ASSET_SOURCES, runtimeUrl, type AssetSourceId } from '../../assets/asset-sources';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssets } from '../../react/assets-context';
import { Z } from './characters';
import { FishDeliveryOutfit, type FishDeliveryKind } from './FishDeliveryOutfit';
import { FISH_HALF, RETURN_PIVOT, type FishPose, type ReturnFrame } from './chimney-return';

const SHEETS: Record<'fall_roll' | 'tap_peace', { id: AssetSourceId; scale: number; foot: RoomPoint }> = {
  fall_roll: { id: 'src.fish.fall_roll', scale: FISH_FALL_ROLL.scale, foot: FISH_FALL_ROLL.foot },
  tap_peace: { id: 'src.fish.tap_peace', scale: FISH_TAP_PEACE.scale, foot: FISH_TAP_PEACE.foot },
};
const SHEET_IDS: AssetSourceId[] = ['src.fish.fall_roll', 'src.fish.tap_peace'];

function FishSprite(props: { pose: FishPose; stars: boolean; label: string; fishOutfit?: FishDeliveryKind }) {
  const { pose } = props;
  const { lookup, validity } = useAssets(SHEET_IDS);
  const sheet = SHEETS[pose.frame.sheet];
  const info = lookup(sheet.id);
  const ok = (validity.get('slot.fish.chimney-return') ?? 'ok') === 'ok' && info?.status === 'ok' && info.size && info.cells;
  const cell = ok ? info.cells?.[pose.frame.cell] : undefined;
  const shift = pose.pivot === 'pot' ? -FISH_HALF * (1 - pose.sy) : pose.pivot === 'feet' ? FISH_HALF * (1 - pose.sy) : 0;
  const s = sheet.scale;
  return (
    <div
      role="img"
      aria-label={props.label}
      data-return-frame={`${pose.frame.sheet}#${pose.frame.cell}`}
      className="pointer-events-none absolute"
      style={{
        left: pose.cx,
        top: pose.cy,
        width: 0,
        height: 0,
        transformOrigin: '0 0',
        transform: `rotate(${pose.rotDeg}deg) translate(0px, ${shift}px) scale(${pose.sx}, ${pose.sy})`,
        opacity: pose.opacity,
        zIndex: pose.behindFrame ? Z.behindOccluder : Z.characters,
      }}
    >
      {cell && info?.size ? (
        <div
          className="absolute"
          style={{
            left: -sheet.foot.x * s,
            top: FISH_HALF - sheet.foot.y * s,
            width: cell.w * s,
            height: cell.h * s,
            backgroundImage: `url(${runtimeUrl(ASSET_SOURCES[sheet.id].path)})`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: `${info.size.w * s}px ${info.size.h * s}px`,
            backgroundPosition: `${-cell.x * s}px ${-cell.y * s}px`,
          }}
        >
          {props.fishOutfit&&<FishDeliveryOutfit kind={props.fishOutfit} sourceId={sheet.id} cell={cell}/>}
        </div>
      ) : (
        info && info.status !== 'loading' && info.status !== 'idle' && (
          <div
            data-placeholder="pose"
            className="absolute flex items-center justify-center rounded-xl border-[3px] border-dashed border-[#f0d9a4]/85 bg-[#1e130b]/70 text-[18px] text-[#f6e8c8]"
            style={{ left: -70, top: -FISH_HALF, width: 140, height: FISH_HALF * 2 }}
          >
            {props.label}
          </div>
        )
      )}
      {props.stars && <DizzyStars />}
    </div>
  );
}

function DizzyStars() {
  return (
    <div aria-hidden className="absolute" style={{ left: 0, top: -FISH_HALF - 18 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="dizzy-star" style={{ animationDelay: `${-i * 0.27}s` }}>
          ✦
        </span>
      ))}
    </div>
  );
}

/** 房间内的部分：放在 MainHearthRoom 里，随镜头一起旋转。 */
export function ChimneyReturnRoomLayer(props: { frame: ReturnFrame; fishOutfit?: FishDeliveryKind }) {
  const { frame } = props;
  const { t } = useI18n();
  const label = `${t('char.fish')} · ${t('state.fish.chimney_return')}`;
  const nodes: ReactNode[] = [];
  if (frame.soot !== null) {
    const k = frame.soot;
    for (let i = 0; i < 12; i += 1) {
      const a = Math.PI * (0.15 + (0.7 * i) / 11);
      const d = 30 + 150 * (1 - (1 - k) * (1 - k)) * (0.6 + ((i * 37) % 10) / 25);
      const size = 18 + 46 * k * (0.6 + ((i * 13) % 7) / 10);
      nodes.push(
        <span
          key={`soot${i}`}
          className="absolute rounded-full"
          style={{
            left: 925 + Math.cos(a) * d * 1.3 - size / 2,
            top: 430 + Math.sin(a) * d * 0.55 - size / 2,
            width: size,
            height: size,
            background: i % 4 === 0 ? 'radial-gradient(circle, rgba(255,210,122,0.9), transparent 65%)' : 'radial-gradient(circle, rgba(40,34,44,0.85), rgba(40,34,44,0) 70%)',
            opacity: (1 - k) * 0.9,
            zIndex: Z.frontVfx,
          }}
        />,
      );
    }
  }
  for (const [di, d] of frame.dust.entries()) {
    const n = d.big ? 10 : 6;
    for (let i = 0; i < n; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const reach = (d.big ? 150 : 80) * (0.4 + (i / n) * 0.8);
      const k = 1 - (1 - d.k) * (1 - d.k);
      const size = (d.big ? 26 : 16) * (0.6 + 0.8 * d.k);
      nodes.push(
        <span
          key={`dust${di}-${i}`}
          className="absolute rounded-full"
          style={{
            left: d.at.x + side * reach * k - size / 2,
            top: d.at.y - 12 - 30 * Math.sin(Math.PI * d.k) * (0.5 + (i % 3) / 3) - size / 2,
            width: size,
            height: size,
            background: 'radial-gradient(circle, rgba(226,206,170,0.85), rgba(226,206,170,0) 70%)',
            opacity: 1 - d.k,
            zIndex: Z.frontVfx,
          }}
        />,
      );
    }
  }
  // 减弱动态效果版本只留"铛！"字，不放扩散的闪圈
  if (frame.clang && frame.variant === 'flip') {
    const k = frame.clang.k;
    for (const [i, r] of [
      [0, 40 + 260 * k],
      [1, 20 + 170 * Math.max(0, k - 0.12)],
    ] as const) {
      nodes.push(
        <span
          key={`ring${i}`}
          className="absolute rounded-full"
          style={{
            left: frame.clang.at.x - r,
            top: frame.clang.at.y - r * 0.45,
            width: r * 2,
            height: r * 0.9,
            border: `${i === 0 ? 6 : 4}px solid rgba(255, 244, 200, ${0.85 * (1 - k)})`,
            boxShadow: `0 0 24px rgba(255, 214, 130, ${0.6 * (1 - k)})`,
            zIndex: Z.frontVfx,
          }}
        />,
      );
    }
  }
  if (frame.sparkle !== null) {
    const k = frame.sparkle;
    [-90, 70, -40, 110].forEach((dx, i) =>
      nodes.push(
        <span
          key={`spark${i}`}
          className="absolute text-[34px] text-[#fff2c2]"
          style={{
            left: RETURN_PIVOT.x + dx,
            top: RETURN_PIVOT.y - 130 + (i % 2) * 40 - k * 30,
            opacity: Math.sin(Math.PI * Math.min(1, k * 1.4 + i * 0.08)),
            textShadow: '0 0 12px rgba(255,214,130,0.95)',
            zIndex: Z.frontVfx,
          }}
        >
          ✦
        </span>,
      ),
    );
  }
  return (
    <>
      {frame.fish.map((p, i) => (
        <FishSprite key={i} pose={p} stars={frame.stars && i === 0} label={label} fishOutfit={props.fishOutfit} />
      ))}
      {nodes}
    </>
  );
}

/** 房间坐标 → 屏幕（舞台）坐标：与 MainView 的镜头变换一致。 */
export function returnScreenPoint(frame: ReturnFrame, p: RoomPoint): RoomPoint {
  const a = (frame.camera.rotateDeg * Math.PI) / 180;
  const s = frame.camera.scale;
  const dx = (p.x - RETURN_PIVOT.x) * s;
  const dy = (p.y - RETURN_PIVOT.y) * s;
  return {
    x: RETURN_PIVOT.x + dx * Math.cos(a) - dy * Math.sin(a) + frame.camera.shakeX,
    y: RETURN_PIVOT.y + dx * Math.sin(a) + dy * Math.cos(a) + frame.camera.shakeY,
  };
}

export function returnCameraTransform(frame: ReturnFrame | null): string | undefined {
  if (!frame || frame.variant === 'calm') return undefined;
  const c = frame.camera;
  return `translate(${c.shakeX}px, ${c.shakeY}px) rotate(${c.rotateDeg}deg) scale(${c.scale})`;
}

/** 旋转时露出的夜空底：房子在夜空里被她带着翻回来。 */
export function ReturnBackdrop() {
  return <div aria-hidden className="return-backdrop absolute inset-0" />;
}

/** 屏幕空间：速度线、"铛！"、黑幕（从烟囱里出来时的一片黑）。 */
export function ChimneyReturnScreenLayer(props: { frame: ReturnFrame }) {
  const { frame } = props;
  const { t } = useI18n();
  const clangAt = frame.clang ? returnScreenPoint(frame, frame.clang.at) : null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" style={{ zIndex: 70 }}>
      {frame.speedLines > 0 && (
        <svg width={ROOM_W} height={ROOM_H} className="absolute inset-0" style={{ opacity: frame.speedLines * 0.55 }}>
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2 + frame.camera.rotateDeg * 0.004;
            const r0 = 330 + (i % 3) * 40;
            const r1 = r0 + 260 + (i % 4) * 60;
            return (
              <line
                key={i}
                x1={RETURN_PIVOT.x + Math.cos(a) * r0}
                y1={RETURN_PIVOT.y + Math.sin(a) * r0}
                x2={RETURN_PIVOT.x + Math.cos(a) * r1}
                y2={RETURN_PIVOT.y + Math.sin(a) * r1}
                stroke="#fff4d6"
                strokeWidth={i % 3 === 0 ? 6 : 3}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
      )}
      {clangAt && frame.clang && (
        <div
          className="return-sfx absolute"
          style={{
            left: clangAt.x,
            top: clangAt.y,
            transform: `translate(-50%, -50%) translate(${frame.variant === 'flip' ? 60 : 50}px, -40px) scale(${frame.variant === 'flip' ? 0.7 + 0.5 * Math.min(1, frame.clang.k * 5) : 1}) rotate(-8deg)`,
            opacity: frame.clang.k < 0.7 ? 1 : 1 - (frame.clang.k - 0.7) / 0.3,
          }}
        >
          {t('return.clang')}
        </div>
      )}
      {frame.blackout > 0 && <div className="absolute inset-0 bg-[#07040c]" style={{ opacity: frame.blackout }} />}
    </div>
  );
}
