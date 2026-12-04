import { motion, useReducedMotion, type Easing, type HTMLMotionProps } from 'motion/react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BOOKSHELF_PORTAL, ROOM_H, ROOM_W } from '../../assets/layout';
import type { SceneId } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineSnapshot } from '../../react/engine-context';

/** 固定 1672×941 房间坐标系，按视口 contain 缩放，四周深木色留边。 */
export function Stage(props: { children: ReactNode; transparent?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.1, Math.min(r.width / ROOM_W, r.height / ROOM_H)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={props.transparent ? "relative h-full w-full overflow-hidden" : "relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,#2a1a10,#0d0805)]"}>
      <div
        className={props.transparent ? "absolute left-1/2 top-1/2 overflow-hidden" : "absolute left-1/2 top-1/2 overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.8)]"}
        style={{ width: ROOM_W, height: ROOM_H, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: 'center' }}
      >
        {props.children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 书架星光传送门转场

const PORTAL_MAX_R = 1850;
const PORTAL_EXPAND_EASE: Easing = [0.25, 0.85, 0.35, 1];
const PORTAL_CONTRACT_EASE: Easing = [0.42, 0.08, 0.2, 1];

interface StarMote {
  id: number;
  angleRad: number;
  startR: number;
  endR: number;
  size: number;
  delay: number;
  diamond: boolean;
  tint: string;
}

function buildPortalMotes(toArchive: boolean): StarMote[] {
  const tints = ['#fff4c4', '#ffd778', '#e6d8ff', '#ffeaa0'];
  return Array.from({ length: 16 }, (_, i) => {
    const angleRad = (i / 16) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.09);
    const spread = 180 + (i % 5) * 145;
    const startR = toArchive ? 24 + (i % 3) * 18 : Math.min(PORTAL_MAX_R * 0.72, 260 + spread);
    const endR = toArchive ? Math.min(PORTAL_MAX_R * 0.82, 320 + spread) : 14 + (i % 3) * 12;
    return {
      id: i,
      angleRad,
      startR,
      endR,
      size: i % 3 === 0 ? 18 : 10 + (i % 4) * 2,
      delay: (i % 4) * 0.04,
      diamond: i % 3 === 0,
      tint: tints[i % tints.length] as string,
    };
  });
}

/**
 * 书架星光传送门转场（总时长取自引擎的 transition.durationMs，默认 950 ms，≤1000 ms）：
 * - main -> archive：`main` 在下，`archive` 在上，从右侧书架中心 (1390, 345) 圆形虹膜展开至整屋；
 * - archive -> main：`main` 在下，`archive` 在上，圆形虹膜收缩回右侧书架并淡出星光边缘；
 * - 减少动态效果时保持干净的 200 ms 交叉淡化，无虹膜与粒子。
 */
export function SceneRoot(props: { render(scene: SceneId): ReactNode }) {
  const snap = useEngineSnapshot();
  const reduce = useReducedMotion() === true;
  const { t } = useI18n();
  const tr = snap.scene.transition;
  const durationMs = Math.min(1000, tr?.durationMs ?? 950);
  const durationSec = durationMs / 1000;
  const { cx, cy } = BOOKSHELF_PORTAL;

  let shown: SceneId[];
  if (!tr) {
    shown = [snap.scene.scene];
  } else if (reduce) {
    shown = [tr.from, tr.to];
  } else {
    shown = ['main', 'archive'];
  }

  const toArchive = tr?.to === 'archive';
  const fromR = toArchive ? 0 : PORTAL_MAX_R;
  const toR = toArchive ? PORTAL_MAX_R : 0;
  const ease = toArchive ? PORTAL_EXPAND_EASE : PORTAL_CONTRACT_EASE;

  return (
    <div
      className="absolute inset-0"
      style={{ pointerEvents: tr ? 'none' : 'auto' }}
      aria-busy={tr ? true : undefined}
      data-transitioning={tr ? 'true' : undefined}
    >
      {tr && <span className="sr-only">{t('scene.transitionAria')}</span>}
      {shown.map((id) => {
        let zIndex = 1;
        let motionProps: Pick<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'transition'>;
        if (!tr) {
          motionProps = { initial: false, animate: { opacity: 1 }, transition: { duration: 0 } };
        } else if (reduce) {
          const outgoing = id === tr.from;
          zIndex = outgoing ? 1 : 2;
          motionProps = {
            initial: outgoing ? false : { opacity: 0 },
            animate: { opacity: outgoing ? 0 : 1 },
            transition: { duration: 0.2, ease: 'easeInOut' },
          };
        } else if (id === 'main') {
          zIndex = 1;
          motionProps = { initial: false, animate: { opacity: 1 }, transition: { duration: 0 } };
        } else {
          zIndex = 2;
          const fromClip = `circle(${fromR}px at ${cx}px ${cy}px)`;
          const toClip = `circle(${toR}px at ${cx}px ${cy}px)`;
          motionProps = {
            initial: { clipPath: fromClip },
            animate: { clipPath: [fromClip, toClip] },
            transition: { duration: durationSec, ease },
          };
        }

        return (
          <motion.div
            key={id}
            className="absolute inset-0"
            style={{ zIndex, clipPath: tr && !reduce && id === 'archive' ? undefined : 'none' }}
            {...motionProps}
          >
            {props.render(id)}
          </motion.div>
        );
      })}

      {tr && !reduce && (
        <BookshelfPortalVfx
          key={`portal:${tr.startedAt}:${tr.to}`}
          cx={cx}
          cy={cy}
          fromR={fromR}
          toR={toR}
          toArchive={toArchive}
          durationSec={durationSec}
          ease={ease}
        />
      )}
    </div>
  );
}

/** 随传送门边缘同步扩张/收缩的金色星光光环与星尘粒子。 */
function BookshelfPortalVfx(props: {
  cx: number;
  cy: number;
  fromR: number;
  toR: number;
  toArchive: boolean;
  durationSec: number;
  ease: Easing;
}) {
  const { cx, cy, fromR, toR, toArchive, durationSec, ease } = props;
  const motes = useMemo(() => buildPortalMotes(toArchive), [toArchive]);
  const ringOpacity = toArchive ? [0, 1, 0.92, 0] : [0.2, 0.95, 1, 0];
  const ringTimes = toArchive ? [0, 0.1, 0.72, 1] : [0, 0.2, 0.86, 1];

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 5 }}>
      {/* 书架中心星光核心闪光 */}
      <motion.div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          left: cx,
          top: cy,
          width: 260,
          height: 260,
          background:
            'radial-gradient(circle, rgba(255,248,214,0.92) 0%, rgba(255,214,132,0.48) 34%, rgba(178,154,255,0.22) 58%, transparent 74%)',
          mixBlendMode: 'screen',
        }}
        initial={{ opacity: toArchive ? 0.2 : 0, scale: toArchive ? 0.4 : 1.1 }}
        animate={{
          opacity: toArchive ? [0.2, 0.95, 0] : [0, 0.85, 0],
          scale: toArchive ? [0.4, 1.45, 1.9] : [1.4, 1.0, 0.35],
        }}
        transition={{ duration: durationSec, ease: 'easeInOut' }}
      />

      {/* 与 clipPath 完全同步扩张/收缩的金色星光圆环 */}
      <svg
        width={ROOM_W}
        height={ROOM_H}
        viewBox={`0 0 ${ROOM_W} ${ROOM_H}`}
        className="absolute inset-0"
        style={{ mixBlendMode: 'screen' }}
      >
        <defs>
          <filter id="portal-rim-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <motion.g
          initial={{ opacity: ringOpacity[0] }}
          animate={{ opacity: ringOpacity }}
          transition={{ duration: durationSec, times: ringTimes }}
        >
          <motion.circle
            cx={cx}
            cy={cy}
            fill="none"
            stroke="rgba(182, 160, 255, 0.42)"
            strokeWidth={22}
            filter="url(#portal-rim-glow)"
            initial={{ r: fromR }}
            animate={{ r: [fromR, toR] }}
            transition={{ duration: durationSec, ease }}
          />
          <motion.circle
            cx={cx}
            cy={cy}
            fill="none"
            stroke="rgba(255, 214, 130, 0.68)"
            strokeWidth={10}
            filter="url(#portal-rim-glow)"
            initial={{ r: fromR }}
            animate={{ r: [fromR, toR] }}
            transition={{ duration: durationSec, ease }}
          />
          <motion.circle
            cx={cx}
            cy={cy}
            fill="none"
            stroke="#fff4cf"
            strokeWidth={3.5}
            initial={{ r: fromR }}
            animate={{ r: [fromR, toR] }}
            transition={{ duration: durationSec, ease }}
          />
        </motion.g>
      </svg>

      {/* 随传送门星环飞散/收敛的星光微粒 */}
      {motes.map((m) => {
        const sx = cx + Math.cos(m.angleRad) * m.startR;
        const sy = cy + Math.sin(m.angleRad) * m.startR;
        const ex = cx + Math.cos(m.angleRad) * m.endR;
        const ey = cy + Math.sin(m.angleRad) * m.endR;
        return (
          <motion.span
            key={m.id}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: 0,
              top: 0,
              width: m.size,
              height: m.size,
              color: m.tint,
              textShadow: '0 0 12px rgba(255, 224, 150, 0.95)',
            }}
            initial={{ x: sx, y: sy, opacity: 0, scale: 0.4, rotate: 0 }}
            animate={{
              x: [sx, ex],
              y: [sy, ey],
              opacity: [0, 1, 0.85, 0],
              scale: [0.4, 1.15, 0.65],
              rotate: m.diamond ? [0, 90] : [0, 45],
            }}
            transition={{
              duration: Math.max(0.35, durationSec - m.delay),
              delay: m.delay,
              ease: 'easeOut',
            }}
          >
            {m.diamond ? (
              <svg viewBox="0 0 24 24" className="h-full w-full fill-current">
                <path d="M12 1c1 6.2 4.8 10 11 11-6.2 1-10 4.8-11 11-1-6.2-4.8-10-11-11 6.2-1 10-4.8 11-11Z" />
              </svg>
            ) : (
              <span
                className="block h-full w-full rounded-full"
                style={{ background: `radial-gradient(circle, ${m.tint}, rgba(255,214,130,0.45) 55%, transparent 72%)` }}
              />
            )}
          </motion.span>
        );
      })}
    </div>
  );
}
