// 屋顶跑酷画面（rooftop-run-chimney-return Requirements 1.4、2、3.5、5.3、6.1、7.1）。
// 418×235 像素画布按 4 倍铺满 1672×941 房间坐标；HUD 与气泡是 DOM，文字清晰、可翻译。
import { useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CurrentPerformance } from '../../engine/director/director-queue';
import type { ExcursionState } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import {
  PLAYER_IDLE_HANDBACK_S,
  RooftopSession,
  VIEW_H,
  VIEW_W,
  emptyKeys,
  type ControlMode,
  type KeyState,
} from '../../rooftop/session';
import { DataSourceTag } from '../hud/DataSourceTag';
import { FISH_SPRITE, FishMotion, blitFish, paintFish } from './draw-fish';
import { MOAI_SPRITE, blitMoai, paintMoai } from './draw-moai';
import { drawPlatforms, drawRain, drawVignette } from './draw-world';
import { drawParallax, drawSky, type Cam } from './rain-industrial';
import { drawHearthParallax, drawHearthSky } from './hearth-night';
import { drawWindmeadowPassage, passageZone } from './windmeadow-passage';
import { drawEdenParallax, drawEdenSky } from './eden-landscape';
import { Particles } from './particles';
import { rect, type Ctx } from './pixel';

/** 画布像素 → 房间像素 */
export const ROOFTOP_SCALE = 4;

type Action = 'left' | 'right' | 'jump' | 'dash' | 'down';
const KEYMAP: Readonly<Record<string, Action>> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  KeyZ: 'jump',
  KeyK: 'jump',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyX: 'dash',
  KeyJ: 'dash',
  ArrowDown: 'down',
  KeyS: 'down',
};

function offscreen(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') as Ctx };
}

interface HudState {
  control: ControlMode;
  idleLeft: number;
}

export interface RooftopRunProps {
  excursion: ExcursionState;
  active: boolean;
  current: CurrentPerformance | null;
  liveDown: boolean;
  onArrived(excursionId: number): void;
  desktopControl?: boolean;
  onDesktopRelease?: () => void;
}

export function RooftopRun(props: RooftopRunProps) {
  const { excursion, active, current, liveDown, onArrived } = props;
  const { t } = useI18n();
  const reduce = useReducedMotion() === true;
  const theme = excursion.theme ?? 'hearth-night';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const session = useMemo(() => new RooftopSession(theme), [theme]);
  const passageBuffer = useMemo(() => theme === "windmeadow" ? offscreen(VIEW_W, VIEW_H) : null, [theme]);
  const keys = useRef<KeyState>(emptyKeys());
  const fishOff = useMemo(() => offscreen(FISH_SPRITE.w, FISH_SPRITE.h), []);
  const moaiOff = useMemo(() => offscreen(MOAI_SPRITE.w, MOAI_SPRITE.h), []);
  const particles = useMemo(() => new Particles(reduce), [reduce]);
  const fishBubble = useRef<HTMLDivElement>(null);
  const moaiBubble = useRef<HTMLDivElement>(null);
  const thudText = useRef<HTMLDivElement>(null);
  const thudAt = useRef<{ x: number; y: number; t: number } | null>(null);
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const [hud, setHud] = useState<HudState>({ control: 'auto', idleLeft: PLAYER_IDLE_HANDBACK_S });
  const desktopRelease = useRef(props.onDesktopRelease);
  desktopRelease.current = props.onDesktopRelease;
  const arrivedRef = useRef(onArrived);
  arrivedRef.current = onArrived;
  const steamUntil = useRef(0);

  // 研究结束：等她落地后回家（引擎只在 homing 时给出类型）
  const homingKind = excursion.phase === 'homing' ? excursion.homing?.kind : undefined;
  useEffect(() => {
    if (homingKind) session.beginHoming(homingKind);
  }, [homingKind, session]);

  useEffect(() => {
    session.onArrived = () => arrivedRef.current(excursion.id);
    return () => {
      session.onArrived = null;
    };
  }, [session, excursion.id]);

  // 屋顶上演的研究进度：头顶冒蒸汽
  const fishCue =
    current && (current.record.event.type === 'research.progress' || current.record.event.type === 'research.started') ? current : null;
  useEffect(() => {
    if (fishCue && fishCue.record.event.type === 'research.progress') steamUntil.current = session.t + 1.8;
  }, [fishCue, session]);

  // 键盘：只在屋顶可见时接管游戏键；焦点在按钮 / 下拉框上时让控件自己处理空格与回车
  useEffect(() => {
    if (!active || props.desktopControl) {
      keys.current = emptyKeys();
      return undefined;
    }
    const down = (e: KeyboardEvent) => {
      const a = KEYMAP[e.code];
      if (!a || e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('select, input, textarea')) return;
      const onControl = !!target?.closest?.('button, a, [role="switch"], [role="radio"]');
      // 还没接手时，焦点在按钮上的空格交给按钮（键盘用户在点 Dock）；接手之后空格就是跳
      if (e.code === 'Space' && onControl && session.control !== 'player') return;
      e.preventDefault();
      // 开始玩了：把焦点从按钮上移开，免得松开空格时又点一次按钮
      if (onControl && target instanceof HTMLElement) target.blur();
      const k = keys.current;
      if (e.repeat) return;
      k.anyPress = true;
      if (a === 'jump') {
        k.jump = true;
        k.jumpPresses += 1;
      } else if (a === 'dash') {
        k.dashPresses += 1;
      } else {
        k[a] = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      const k = keys.current;
      if (a === 'jump') k.jump = false;
      else if (a !== 'dash') k[a] = false;
    };
    const blur = () => {
      keys.current = emptyKeys();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [active, session, props.desktopControl]);

  useEffect(() => {
    if (!props.desktopControl || !active) return;
    const cmd = (event: Event) => {
      const action=(event as CustomEvent<string>).detail;
      if(action==='takeover') session.takeOver();
      else if(action==='release'){keys.current=emptyKeys();session.handBack();}
    };
    const key = (event: Event) => {
      const {code,down,repeat}=(event as CustomEvent<{code:string;down:boolean;repeat:boolean}>).detail;
      const action=KEYMAP[code];
      if(!action || session.control!=='player')return;
      const k=keys.current;
      if(!down){if(action==='jump')k.jump=false;else if(action!=='dash')k[action]=false;return;}
      if(repeat)return;
      k.anyPress=true;
      if(action==='jump'){k.jump=true;k.jumpPresses++;}
      else if(action==='dash')k.dashPresses++;
      else k[action]=true;
    };
    window.addEventListener('hearth:run-command',cmd);
    window.addEventListener('hearth:run-key',key);
    return ()=>{window.removeEventListener('hearth:run-command',cmd);window.removeEventListener('hearth:run-key',key);};
  }, [active, props.desktopControl, session]);

  // The game may hand back by itself (idle timeout, recall, or locked homing).
  const wasPlayer=useRef(false);
  useEffect(()=>{
    if(!props.desktopControl)return;
    if(wasPlayer.current && hud.control!=='player'){
      keys.current=emptyKeys();desktopRelease.current?.();
    }
    wasPlayer.current=hud.control==='player';
  },[hud.control,props.desktopControl]);

  // 主循环：只在可见时推进（切回主厅、进档案室、专注时暂停在原地）
  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d') as Ctx;
    ctx.imageSmoothingEnabled = false;
    let raf = 0;
    let last = performance.now();
    const fishMotion = new FishMotion();
    let lastHud = '';
    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      session.update(dt, keys.current);
      for (const e of session.events) {
        particles.spawn(e);
        if (e.kind === 'thud') thudAt.current = { x: e.x, y: e.y, t: session.t };
      }
      session.events.length = 0;
      particles.update(dt);
      draw(ctx, session.t, dt);
      const h: HudState = { control: session.control, idleLeft: Math.max(0, Math.ceil(PLAYER_IDLE_HANDBACK_S - session.playerIdle)) };
      const key = `${h.control}:${h.idleLeft}`;
      if (key !== lastHud) {
        lastHud = key;
        setHud(h);
      }
      raf = requestAnimationFrame(frame);
    };

    const draw = (c: Ctx, time: number, dt: number) => {
      const s = session;
      const shake = !reduce && s.shakeT > 0 ? s.shakeMag * (s.shakeT / 0.42) : 0;
      const cam: Cam = {
        x: Math.round(s.cam.x + (shake ? (Math.random() - 0.5) * 2 * shake : 0)),
        y: Math.round(s.cam.y + (shake ? (Math.random() - 0.5) * 2 * shake : 0)),
      };
      c.imageSmoothingEnabled = false;
      if (theme === 'rainworks') {
        drawSky(c);
        drawParallax(c, cam, time, reduce);
      } else if (theme === 'windmeadow' && passageBuffer) {
        drawWindmeadowPassage(c, passageBuffer.ctx, s.world, cam, time, reduce);
        const zone = passageZone(s.body.x, s.body.y);
        if (c.canvas.dataset.passageZone !== zone) c.canvas.dataset.passageZone = zone;
      } else if (theme === 'eden-orbit') {
        drawEdenSky(c);
        drawEdenParallax(c, cam, time, reduce);
      } else {
        drawHearthSky(c, cam, time, reduce);
        drawHearthParallax(c, cam, time, reduce);
      }
      drawPlatforms(c, s.world, cam, time, reduce, theme);
      particles.draw(c, cam);

      const look = s.look();
      const b = s.body;
      paintFish(fishOff.ctx, look, time, fishMotion, dt);
      // 冲刺残影
      if (b.dashT > 0) trail.current.push({ x: b.x, y: b.y, t: time });
      trail.current = trail.current.filter((p) => time - p.t < 0.16);
      for (const p of trail.current) blitFish(c, fishOff.canvas, look, p.x - cam.x, p.y - cam.y, 0.22 * (1 - (time - p.t) / 0.16));
      if (!look.blink) {
        c.save();
        if (look.clipY !== null) {
          c.beginPath();
          c.rect(0, 0, VIEW_W, look.clipY - cam.y);
          c.clip();
        }
        blitFish(c, fishOff.canvas, look, b.x - cam.x, b.y - cam.y);
        c.restore();
      }
      // 眼冒金星
      if (look.dizzy && s.phase !== 'iris' && s.phase !== 'done') {
        for (let i = 0; i < 3; i += 1) {
          const a = time * 6 + (i * Math.PI * 2) / 3;
          const sx = b.x - cam.x + Math.cos(a) * 7;
          const sy = b.y - cam.y - 33 + Math.sin(a) * 2;
          rect(c, sx, sy, 1, 1, '#fff4c4');
          rect(c, sx - 1, sy, 3, 1, '#ffd27a');
          rect(c, sx, sy - 1, 1, 3, '#ffd27a');
        }
      }
      // 研究进度：锅顶冒蒸汽
      if (time < steamUntil.current && Math.floor(time * 10) % 3 === 0) {
        particles.spawn({ kind: 'pop', x: b.x + (Math.random() - 0.5) * 4, y: b.y - 30, power: 0.3, facing: b.facing });
      }
      if (s.moai) {
        paintMoai(moaiOff.ctx, s.moai.stage === 'pause' || s.moai.stage === 'sit');
        blitMoai(c, moaiOff.canvas, s.moai.x - cam.x, s.moai.y - cam.y, s.moai.scale, s.moai.alpha);
      }
      if (!reduce && theme === 'rainworks') drawRain(c, time);
      if (theme !== 'windmeadow') drawVignette(c);
      // 钻进烟囱后黑圈收拢
      if (s.iris > 0 && s.goal) {
        const cx = s.goal.x + s.goal.w / 2 - cam.x;
        const cy = s.goal.y - cam.y;
        const r = (1 - s.iris) * 300;
        c.fillStyle = '#07040c';
        c.beginPath();
        c.rect(0, 0, VIEW_W, VIEW_H);
        if (r > 0.5) c.arc(cx, cy, r, 0, Math.PI * 2, true);
        c.fill('evenodd');
      }
      placeOverlays(cam);
    };

    const place = (el: HTMLDivElement | null, show: boolean, x: number, y: number) => {
      if (!el) return;
      el.style.display = show ? '' : 'none';
      if (show) el.style.transform = `translate(${Math.round(x * ROOFTOP_SCALE)}px, ${Math.round(y * ROOFTOP_SCALE)}px) translate(-50%, -100%)`;
    };
    const placeOverlays = (cam: Cam) => {
      const s = session;
      const b = s.body;
      const fishShow = fishBubble.current?.dataset['show'] === '1' && s.phase !== 'iris' && s.phase !== 'done';
      place(fishBubble.current, fishShow, b.x - cam.x, b.y - cam.y - 45);
      const m = s.moai;
      place(moaiBubble.current, !!m && m.stage === 'talk', (m?.x ?? 0) - cam.x, (m?.y ?? 0) - cam.y - 46);
      const th = thudAt.current;
      const thShow = !!th && s.t - th.t < 0.7;
      place(thudText.current, thShow, (th?.x ?? 0) - cam.x, (th?.y ?? 0) - cam.y - 44 - (th ? (s.t - th.t) * 14 : 0));
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, session, particles, fishOff, moaiOff, reduce, theme, passageBuffer]);

  const homing = excursion.phase === 'homing' ? excursion.homing : undefined;
  const status = homing ? (homing.kind === 'interrupted' ? t('rooftop.status.interrupted') : t('rooftop.status.homing')) : t('rooftop.status.out');
  const source = homing?.source ?? excursion.source;
  const controlText =
    hud.control === 'player'
      ? t('rooftop.control.player', { s: hud.idleLeft })
      : hud.control === 'locked'
        ? t('rooftop.control.locked')
        : t('rooftop.control.auto');
  const containerStyle: CSSProperties = {
    zIndex: 80,
    opacity: active ? 1 : 0,
    visibility: active ? 'visible' : 'hidden',
    transition: active ? 'opacity 200ms ease-out' : 'opacity 200ms ease-in, visibility 0s linear 200ms',
  };

  return (
    <div
      className={`absolute inset-0 overflow-hidden ${reduce ? 'rooftop-enter-reduced' : 'rooftop-enter'}`}
      style={containerStyle}
      data-rooftop={excursion.phase}
      data-rooftop-theme={theme}
      role="region"
      aria-label={t('rooftop.aria')}
      aria-hidden={!active}
    >
      <canvas
        ref={canvasRef}
        width={VIEW_W}
        height={VIEW_H}
        className="absolute left-0 top-0"
        style={{ width: VIEW_W * ROOFTOP_SCALE, height: 941, imageRendering: 'pixelated' }}
      />
      {/* 气泡与拟声字：位置每帧由画布坐标换算 */}
      <div ref={fishBubble} data-show={fishCue ? '1' : '0'} className="rooftop-bubble pointer-events-none absolute left-0 top-0" style={{ display: 'none' }}>
        {fishCue && (
          <>
            <span>{t(`bubble.${fishCue.record.event.type}`)}</span>
            <DataSourceTag source={fishCue.record.dataSource} className="text-[15px]" />
          </>
        )}
      </div>
      <div ref={moaiBubble} className="rooftop-bubble rooftop-bubble-moai pointer-events-none absolute left-0 top-0" style={{ display: 'none' }}>
        {t('rooftop.moai')}
      </div>
      <div ref={thudText} className="rooftop-sfx pointer-events-none absolute left-0 top-0" style={{ display: 'none' }} aria-hidden>
        {t('rooftop.thud')}
      </div>

      {/* HUD */}
      <div className="rooftop-hud pointer-events-auto absolute left-5 top-5 flex max-w-[620px] flex-col gap-1.5 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2.5 text-[22px] font-bold">
          <span>{t('rooftop.title')}</span>
          <span className="text-[18px] font-semibold opacity-90">· {status}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[16px]">
          <span className="opacity-80">{t('rooftop.source')}</span>
          <DataSourceTag source={source} className="text-[15px]" />
          <span className="ml-2" data-rooftop-control={hud.control}>
            {controlText}
          </span>
          {!props.desktopControl && hud.control === 'auto' && session.canPlayerControl() && (
            <button type="button" className="rooftop-btn focus-ring" onClick={() => session.takeOver()}>
              {t('rooftop.takeover')}
            </button>
          )}
          {!props.desktopControl && hud.control === 'player' && (
            <button type="button" className="rooftop-btn focus-ring" onClick={() => session.handBack()}>
              {t('rooftop.handBack')}
            </button>
          )}
        </div>
        {liveDown && <div className="text-[15px] text-[#ffd98a]">{t('rooftop.liveDown')}</div>}
      </div>
      <div className="rooftop-keys pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg px-4 py-1.5 text-center text-[16px]">
        <div>{t('rooftop.keys')}</div>
        <div className="text-[14px] opacity-75">{t('rooftop.note')}</div>
      </div>
    </div>
  );
}
