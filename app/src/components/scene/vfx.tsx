// 程序化光影与粒子：只表现光、火、雨、烟和状态图标，不模仿角色或场景美术（design：场景组件）。
import { useEffect, useMemo, useRef } from 'react';
import { ARCHIVE, MAIN, polygonToClipPath, type RoomBox, type RoomPoint } from '../../assets/layout';
import type { VfxId } from '../../engine/characters/states';
import { useI18n } from '../../i18n/I18nProvider';
import { Z } from './characters';

function seeded(n: number): number[] {
  // 固定伪随机，保证每次渲染粒子分布一致
  const out: number[] = [];
  let s = 1234567 + n * 7919;
  for (let i = 0; i < n; i += 1) {
    s = (s * 16807) % 2147483647;
    out.push((s % 10000) / 10000);
  }
  return out;
}

export function FireGlow(props: { dimmed: boolean }) {
  const f = MAIN.firebox;
  return (
    <div className="pointer-events-none absolute" style={{ zIndex: Z.backVfx, opacity: props.dimmed ? 0.6 : 1, transition: 'opacity 600ms' }} aria-hidden>
      <div
        className="absolute rounded-[50%]"
        style={{
          left: f.x - 40,
          top: f.y + 10,
          width: f.w + 80,
          height: f.h + 30,
          background: 'radial-gradient(ellipse at 50% 70%, rgba(255,190,90,0.75), rgba(255,120,30,0.35) 45%, transparent 70%)',
          mixBlendMode: 'screen',
          animation: 'fire-flicker 1.7s ease-in-out infinite',
        }}
      />
      <div
        className="absolute rounded-[50%]"
        style={{
          left: 560,
          top: 430,
          width: 760,
          height: 420,
          background: 'radial-gradient(ellipse at 50% 30%, rgba(255,170,80,0.35), rgba(255,140,60,0.12) 50%, transparent 72%)',
          mixBlendMode: 'screen',
          animation: 'warm-pulse 3.2s ease-in-out infinite',
        }}
      />
    </div>
  );
}

export function Embers(props: { dimmed: boolean }) {
  const f = MAIN.firebox;
  const r = useMemo(() => seeded(36), []);
  return (
    <div className="reduce-hide pointer-events-none absolute" style={{ zIndex: Z.backVfx, opacity: props.dimmed ? 0.5 : 1 }} aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={
            {
              left: f.x + 30 + (r[i] as number) * (f.w - 60),
              top: f.y + f.h - 50 - (r[i + 12] as number) * 40,
              width: 4 + (r[i + 24] as number) * 4,
              height: 4 + (r[i + 24] as number) * 4,
              background: 'radial-gradient(circle, #fff3b0, #ff9a2e 60%, transparent 70%)',
              animation: `ember-rise ${2.2 + (r[i] as number) * 2}s ease-out ${(r[i + 12] as number) * 3}s infinite`,
              '--drift': `${((r[i + 24] as number) - 0.5) * 50}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function RainWindow() {
  const w = MAIN.window;
  return (
    <div
      className="pointer-events-none absolute"
      aria-hidden
      style={{
        left: w.x,
        top: w.y,
        width: w.w,
        height: w.h,
        zIndex: Z.backVfx,
        clipPath: polygonToClipPath(MAIN.rainClip, w),
        mixBlendMode: 'screen',
        opacity: 0.55,
        backgroundImage:
          'repeating-linear-gradient(100deg, transparent 0 14px, rgba(190,215,255,0.55) 14px 15px, transparent 15px 31px), repeating-linear-gradient(104deg, transparent 0 22px, rgba(160,190,255,0.35) 22px 23px, transparent 23px 47px)',
        backgroundSize: '120px 160px, 160px 110px',
        animation: 'rain-fall 0.9s linear infinite',
      }}
    />
  );
}

/** 烟囱上冒出的微弱金色火星：唯一的专注期提示，没有声音、不弹窗（Requirement 11.2、11.3）。 */
export function ChimneySpark() {
  const { t } = useI18n();
  const p = MAIN.chimneyTop;
  return (
    <div className="pointer-events-none absolute" data-chimney-spark style={{ left: p.x, top: p.y + 120, zIndex: Z.frontVfx }} role="img" aria-label={t('scene.chimneySpark')}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={
            {
              left: (i - 1) * 10,
              width: 7,
              height: 7,
              background: 'radial-gradient(circle, #fff6c2, #ffcc4d 55%, transparent 70%)',
              boxShadow: '0 0 10px rgba(255,210,90,0.8)',
              animation: `chimney-spark 1.5s ease-out ${i * 0.5}s infinite`,
              '--drift': `${(i - 1) * 8}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function SkylightStars() {
  const r = useMemo(() => seeded(60), []);
  const clip = polygonToClipPath(ARCHIVE.skylightClip);
  return (
    <div className="pointer-events-none absolute inset-0" style={{ clipPath: clip, zIndex: Z.backVfx }} aria-hidden>
      {Array.from({ length: 20 }, (_, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-white"
          style={{
            left: 690 + (r[i] as number) * 250,
            top: (r[i + 20] as number) * 160,
            width: 3 + (r[i + 40] as number) * 3,
            height: 3 + (r[i + 40] as number) * 3,
            boxShadow: '0 0 8px rgba(200,220,255,0.9)',
            animation: `twinkle ${1.6 + (r[i] as number) * 2.4}s ease-in-out ${(r[i + 20] as number) * 2}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

export function LampGlow() {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ zIndex: Z.backVfx }} aria-hidden>
      {ARCHIVE.lamps.map((l, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={{
            left: l.x - l.r * 1.6,
            top: l.y - l.r * 1.6,
            width: l.r * 3.2,
            height: l.r * 3.2,
            background: 'radial-gradient(circle, rgba(255,214,130,0.55), rgba(255,180,90,0.15) 50%, transparent 70%)',
            mixBlendMode: 'screen',
            animation: `lamp-breathe ${3 + i * 0.4}s ease-in-out infinite`,
          }}
        />
      ))}
    </div>
  );
}

export function DustMotes() {
  const r = useMemo(() => seeded(30), []);
  return (
    <div className="reduce-hide pointer-events-none absolute inset-0" style={{ zIndex: Z.frontVfx }} aria-hidden>
      {Array.from({ length: 10 }, (_, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-[#ffe9b8]"
          style={
            {
              left: 600 + (r[i] as number) * 500,
              top: 120 + (r[i + 10] as number) * 400,
              width: 3,
              height: 3,
              opacity: 0.6,
              animation: `dust-drift ${6 + (r[i] as number) * 5}s linear ${(r[i + 20] as number) * 5}s infinite`,
              '--drift': `${((r[i + 20] as number) - 0.5) * 80}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** 拒稿焚烧：Canvas 火花与纸灰在炉膛中心爆发约 1200 ms。只是渲染层组件，不调用任何引擎命令（Requirement 8.7）。 */
export function BurnEffect(props: { at: RoomPoint; durationMs: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = 380;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const parts = Array.from({ length: 90 }, (_, i) => {
      const ash = i % 4 === 0;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
      const speed = 60 + Math.random() * 220;
      return { x: size / 2, y: size / 2 + 40, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: ash ? 3 + Math.random() * 3 : 1.5 + Math.random() * 2.5, ash };
    });
    const start = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const life = Math.min(1, (now - start) / props.durationMs);
      ctx.clearRect(0, 0, size, size);
      // 一团爆燃的光
      const g = ctx.createRadialGradient(size / 2, size / 2 + 40, 4, size / 2, size / 2 + 40, 150);
      g.addColorStop(0, `rgba(255,240,180,${0.85 * (1 - life)})`);
      g.addColorStop(0.4, `rgba(255,140,40,${0.5 * (1 - life)})`);
      g.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      for (const p of parts) {
        const x = p.x + p.vx * t;
        const y = p.y + p.vy * t + 120 * t * t * (p.ash ? -0.2 : 0.6);
        ctx.globalAlpha = Math.max(0, 1 - life);
        ctx.fillStyle = p.ash ? '#6b6158' : life < 0.5 ? '#ffe28a' : '#ff8a2a';
        ctx.beginPath();
        ctx.arc(x, y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (life < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [props.durationMs]);
  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      data-burn-effect
      className="pointer-events-none absolute"
      style={{ left: props.at.x - size / 2, top: props.at.y - size / 2 - 40, zIndex: Z.frontVfx, mixBlendMode: 'screen' }}
      aria-hidden
    />
  );
}

function IconFrame(props: { at: RoomPoint; children: React.ReactNode; label: string }) {
  return (
    <div
      role="img"
      aria-label={props.label}
      className="pointer-events-none absolute"
      style={{ left: props.at.x, top: props.at.y, zIndex: Z.frontVfx, animation: 'icon-pop 260ms ease-out both' }}
    >
      <div className="flex h-[64px] w-[64px] items-center justify-center rounded-full border-[3px] border-[#8a6a3f] bg-[#f3e4c4] shadow-lg">{props.children}</div>
    </div>
  );
}

/** 在锚点处显示某个演出特效。anchorBox 为特效挂靠的角色框或房间点。 */
export function Effect(props: { vfx: VfxId; anchorBox: RoomBox; durationMs: number; label: string }) {
  const { t } = useI18n();
  const b = props.anchorBox;
  const top: RoomPoint = { x: b.x + b.w / 2, y: b.y };
  const iconAt: RoomPoint = { x: b.x + b.w + 8, y: b.y + 20 };
  switch (props.vfx) {
    case 'steam':
    case 'smoke':
      return (
        <div className="pointer-events-none absolute" style={{ left: top.x, top: top.y + 30, zIndex: Z.frontVfx }} aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="absolute rounded-full"
              style={
                {
                  left: (i - 1.5) * 16,
                  width: 28,
                  height: 28,
                  background: props.vfx === 'steam' ? 'radial-gradient(circle, rgba(255,255,255,0.85), transparent 70%)' : 'radial-gradient(circle, rgba(110,110,110,0.8), transparent 70%)',
                  animation: `${props.vfx === 'steam' ? 'steam-up' : 'smoke-up'} 1.4s ease-out ${i * 0.3}s infinite`,
                  '--drift': `${(i - 1.5) * 10}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      );
    case 'sparkle':
      return (
        <div className="pointer-events-none absolute" style={{ left: b.x, top: b.y, width: b.w, height: b.h, zIndex: Z.frontVfx }} aria-hidden>
          {[0.1, 0.85, 0.2, 0.75, 0.5, 0.95].map((fx, i) => (
            <span
              key={i}
              className="absolute text-[28px] text-[#ffe27a]"
              style={{ left: `${fx * 100}%`, top: `${[0.1, 0.2, 0.55, 0.45, 0.02, 0.7][i]! * 100}%`, animation: `sparkle 1.1s ease-in-out ${i * 0.18}s infinite`, textShadow: '0 0 10px #ffd75a' }}
            >
              ✦
            </span>
          ))}
        </div>
      );
    case 'stamp':
      return (
        <div
          className="pointer-events-none absolute rounded-md border-[5px] border-[#c0262d] px-3 py-1 text-[30px] font-black tracking-widest text-[#c0262d]"
          style={{ left: b.x - 40, top: b.y - 70, zIndex: Z.frontVfx + 1, animation: 'stamp-in 420ms ease-out both', background: 'rgba(255,240,230,0.85)' }}
          role="img"
          aria-label={t('vfx.stamp')}
        >
          {t('vfx.stamp')}
        </div>
      );
    case 'icon.empty':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#3a2816" strokeWidth="3">
            <circle cx="17" cy="17" r="10" />
            <path d="M25 25l9 9" />
            <path d="M13 17h8" />
          </svg>
        </IconFrame>
      );
    case 'icon.lock':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#3a2816" strokeWidth="3">
            <rect x="9" y="18" width="22" height="16" rx="3" />
            <path d="M14 18v-5a6 6 0 0112 0v5" />
          </svg>
        </IconFrame>
      );
    case 'icon.hourglass':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#3a2816" strokeWidth="3">
            <path d="M11 6h18M11 34h18M13 6c0 9 14 9 14 14s-14 5-14 14M27 6c0 9-14 9-14 14s14 5 14 14" />
          </svg>
        </IconFrame>
      );
    case 'icon.pause':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="#3a2816">
            <rect x="11" y="9" width="6" height="22" rx="1.5" />
            <rect x="23" y="9" width="6" height="22" rx="1.5" />
          </svg>
        </IconFrame>
      );
    case 'icon.question':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <span className="text-[38px] font-black text-[#6f6a64]">?</span>
        </IconFrame>
      );
    case 'seal.green':
      return (
        <IconFrame at={iconAt} label={props.label}>
          <svg width="44" height="44" viewBox="0 0 44 44">
            <circle cx="22" cy="22" r="18" fill="#2f7d4a" stroke="#1d5531" strokeWidth="3" />
            <path d="M13 22l6 6 12-12" fill="none" stroke="#f3e4c4" strokeWidth="4" strokeLinecap="round" />
          </svg>
        </IconFrame>
      );
    case 'wavy.red':
      return (
        <div
          className="pointer-events-none absolute"
          aria-hidden
          style={{
            left: b.x - 30,
            top: b.y - 18,
            width: b.w + 60,
            height: 14,
            zIndex: Z.bubbles + 1,
            backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='14'%3E%3Cpath d='M0 7 Q5 0 10 7 T20 7' fill='none' stroke='%23d1202a' stroke-width='3'/%3E%3C/svg%3E\")",
            backgroundRepeat: 'repeat-x',
            animation: 'wavy 0.8s linear infinite',
          }}
        />
      );
    case 'burn':
      return null; // BurnEffect 单独渲染在炉膛
  }
}

export function PaperView(props: { at: RoomPoint; rotate?: number; stamped?: boolean; opacity?: number; scale?: number }) {
  return (
    <div
      className="pointer-events-none absolute"
      aria-hidden
      style={{
        left: props.at.x - 24,
        top: props.at.y - 30,
        width: 48,
        height: 60,
        zIndex: Z.frontVfx,
        opacity: props.opacity ?? 1,
        transform: `rotate(${props.rotate ?? -8}deg) scale(${props.scale ?? 1})`,
        background: 'linear-gradient(180deg, #fbf1d8, #e9d4a5)',
        border: '2px solid #a17c48',
        borderRadius: 3,
        boxShadow: '0 4px 10px rgba(0,0,0,0.35)',
      }}
    >
      {[12, 22, 32, 42].map((y) => (
        <span key={y} className="absolute left-[8px] right-[8px] h-[2px] bg-[#b89a6a]" style={{ top: y }} />
      ))}
      {props.stamped && <span className="absolute left-[6px] top-[16px] rotate-[-14deg] rounded-sm border-2 border-[#c0262d] px-[2px] text-[10px] font-black text-[#c0262d]">REV</span>}
    </div>
  );
}

/** 道具飞行：从 A 到 B 的抛物线，焚烧时到达炉膛后变暗缩小。 */
export function FlyingPaper(props: { from: RoomPoint; to: RoomPoint; progress: number; stamped: boolean; intoFire: boolean }) {
  const p = Math.min(1, Math.max(0, props.progress));
  const x = props.from.x + (props.to.x - props.from.x) * p;
  const arc = Math.sin(p * Math.PI) * 140;
  const y = props.from.y + (props.to.y - props.from.y) * p - arc;
  const fade = props.intoFire ? 1 - Math.max(0, (p - 0.7) / 0.3) : 1;
  return <PaperView at={{ x, y }} rotate={-8 + p * 220} stamped={props.stamped} opacity={fade} scale={props.intoFire ? 1 - p * 0.35 : 1} />;
}
