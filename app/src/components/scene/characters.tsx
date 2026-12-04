import { useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { CelFrame, CellRect } from '../../assets/asset-sources';
import { FISH_ENTRANCE_BEHIND_UNTIL, FISH_ENTRANCE_PATH, type RoomBox, type RoomPoint, type SpritePlacement } from '../../assets/layout';
import { resolveRender, type CelInstruction, type RenderInstruction, type SpriteInstruction } from '../../assets/resolve';
import { bindingFor, type StateBinding } from '../../assets/state-bindings';
import { INTRO_MS } from '../../engine/characters/scripts';
import type { CharacterStateId } from '../../engine/characters/states';
import type { DataSource } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssets } from '../../react/assets-context';
import { PenguinSeatAwake } from './PenguinSeatAwake';
import { DataSourceTag } from '../hud/DataSourceTag';
import { GrokClickStar, GrokIdleLoop } from './IdleAnimations';
import { FishDeliveryOutfit, type FishDeliveryKind } from './FishDeliveryOutfit';

export const Z = {
  base: 0,
  backVfx: 10,
  behindOccluder: 20,
  occluder: 30,
  characters: 40,
  frontVfx: 50,
  bubbles: 60,
  hotspots: 70,
} as const;

function lerp(a: RoomPoint, b: RoomPoint, t: number): RoomPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** 入场路径上的锚点：按进度在各段之间线性插值。 */
export function entranceAnchor(progress: number): RoomPoint {
  const path = FISH_ENTRANCE_PATH;
  const p = Math.min(1, Math.max(0, progress));
  const segs = path.length - 1;
  const f = p * segs;
  const i = Math.min(segs - 1, Math.floor(f));
  return lerp(path[i] as RoomPoint, path[i + 1] as RoomPoint, f - i);
}

function frameIndex(count: number, fps: number | undefined, loop: boolean | undefined, elapsedMs: number): number {
  if (!fps || count <= 1) return 0;
  const n = Math.floor((elapsedMs / 1000) * fps);
  return loop ? n % count : Math.min(count - 1, n);
}

function spriteRect(placement: SpritePlacement | { fitBox: RoomBox }, cell: CellRect, anchorOverride?: RoomPoint) {
  if ('fitBox' in placement) {
    const b = placement.fitBox;
    const s = Math.min(b.w / cell.w, b.h / cell.h);
    return { s, left: b.x + (b.w - cell.w * s) / 2, top: b.y + b.h - cell.h * s, width: cell.w * s, height: cell.h * s };
  }
  const s = placement.scale;
  const a = anchorOverride ?? placement.anchor;
  return { s, left: a.x - placement.foot.x * s, top: a.y - placement.foot.y * s, width: cell.w * s, height: cell.h * s };
}

/** 播放图集 cell（CSS background-position），并叠加 CSS 动作（只作用于已认可的姿态）。 */
export function SpriteView(props: {
  instr: SpriteInstruction;
  elapsedMs: number;
  anchorOverride?: RoomPoint;
  zIndex: number;
  cssKey: string;
  label: string;
  fishOutfit?: FishDeliveryKind;
  idleMotion?: boolean;
  clickMotion?: ()=>void;
}) {
  const { instr } = props;
  const click = props.clickMotion;
  const grok = instr.binding.slotId === 'slot.grok.sleep';
  const [grokReady, setGrokReady] = useState(false);
  const [clickReady, setClickReady] = useState(false);
  const showGrok = grok && props.idleMotion === true && !click;
  useEffect(()=>{if(!click)setClickReady(false);},[click]);
  const idx = frameIndex(instr.cells.length, instr.fps, instr.loop, props.elapsedMs);
  const cell = instr.cells[idx] as CellRect;
  const r = spriteRect(instr.binding.placement, cell, props.anchorOverride);
  const motions = (instr.binding.css ?? []).map((m) => `m-${m}`).join(' ');
  return (
    <div
      role="img"
      aria-label={props.label}
      data-slot={instr.binding.slotId}
      data-state={instr.binding.state}
      data-idle-quiet={props.idleMotion === false ? true : undefined}
      className="pointer-events-none absolute"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height, zIndex: props.zIndex }}
    >
      <div
        key={props.cssKey}
        className={`char h-full w-full ${motions}`}
        style={{
          backgroundImage: `url(${instr.url})`,
          visibility: (showGrok && grokReady) || (click && clickReady) ? 'hidden' : undefined,
          backgroundRepeat: 'no-repeat',
          backgroundSize: `${instr.sheetSize.w * r.s}px ${instr.sheetSize.h * r.s}px`,
          backgroundPosition: `${-cell.x * r.s}px ${-cell.y * r.s}px`,
        }}
      >
        {/* 常驻小效果放在呼吸层里，与精灵一起起伏 */}
        {props.fishOutfit&&<FishDeliveryOutfit kind={props.fishOutfit} sourceId={instr.binding.sourceId} cell={cell}/>}
        {instr.binding.sourceId==='src.penguin.rig'&&instr.binding.state!=='penguin.doze'&&<PenguinSeatAwake/>}
        {(instr.binding.ambient ?? []).map((a) =>
          a.kind === 'sleep_bubble' ? <SleepBubble key={a.kind} left={a.at.x * r.s} top={a.at.y * r.s} /> : null,
        )}
      </div>
      {showGrok && <GrokIdleLoop onReady={setGrokReady} ready={grokReady} />}
      {grok && click && <GrokClickStar onReady={setClickReady} onDone={click} />}
    </div>
  );
}

/**
 * 睡眠泡泡（程序化 VFX，不是美术素材）：挂在鼻尖，随呼气鼓起、吸气缩小，
 * 与 m-doze 同一时间轴（12 秒 = 3 次呼吸），第三次呼气鼓到最大时破掉，再从小泡重新冒出。
 */
export function SleepBubble(props: { left: number; top: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute" style={{ left: props.left, top: props.top }}>
      <span className="sleep-bubble" />
      <span className="sleep-bubble-pop" />
    </span>
  );
}

/** 姿态占位：与挂载位同位置、同尺寸，只含文字，不画模仿美术风格的图形（Requirement 2.3、2.6）。 */
export function PosePlaceholder(props: { slotId: string; character: string; state: CharacterStateId; box: RoomBox; zIndex: number }) {
  const { t } = useI18n();
  const small = props.box.w < 200;
  return (
    <div
      role="img"
      data-placeholder="pose"
      data-slot={props.slotId}
      aria-label={`${t('ph.pose')}：${t(`char.${props.character}`)} · ${t(`state.${props.state}`)} · ${props.slotId}`}
      className="absolute flex flex-col items-center justify-center gap-0.5 rounded-xl border-[3px] border-dashed border-[#f0d9a4]/85 bg-[#1e130b]/70 p-1.5 text-center leading-tight text-[#f6e8c8] shadow-[0_0_18px_rgba(0,0,0,0.5)]"
      style={{ left: props.box.x, top: props.box.y, width: props.box.w, height: props.box.h, zIndex: props.zIndex }}
    >
      <div className={`${small ? 'text-[15px]' : 'text-[20px]'} font-bold tracking-wide`}>{t('ph.pose')}</div>
      <div className={small ? 'text-[14px]' : 'text-[18px]'}>{t(`char.${props.character}`)}</div>
      <div className={`${small ? 'text-[12px]' : 'text-[15px]'} text-[#ffd98a]`}>{t(`state.${props.state}`)}</div>
      <div className={`${small ? 'text-[9px]' : 'text-[11px]'} break-all font-mono opacity-75`}>{props.slotId}</div>
    </div>
  );
}

/** 动作占位徽标：角色保持当前真实姿态，旁边显示"动作素材待接入：<slotId>"。 */
export function MotionPlaceholderBadge(props: { slotId: string; box: RoomBox; zIndex: number }) {
  const { t } = useI18n();
  return (
    <div
      data-placeholder="motion"
      data-slot={props.slotId}
      className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-dashed border-[#f0d9a4] bg-[#2a1a10]/85 px-3 py-1 text-[17px] text-[#f6e8c8] shadow"
      style={{ left: props.box.x + props.box.w / 2, top: props.box.y - 6, zIndex: props.zIndex }}
    >
      {t('ph.motion')} · <span className="font-mono text-[14px] text-[#ffd98a]">{props.slotId}</span>
    </div>
  );
}

export function Bubble(props: { text: string; source?: DataSource; box: RoomBox; zIndex: number; animKey: string }) {
  return (
    <div
      key={props.animKey}
      className="parchment pointer-events-none absolute flex max-w-[360px] items-center gap-2 rounded-2xl px-4 py-2 text-[22px] font-semibold leading-snug"
      style={{
        left: props.box.x + props.box.w / 2,
        top: props.box.y - 4,
        transform: 'translate(-50%, -100%)',
        zIndex: props.zIndex,
        animation: 'bubble-in 220ms ease-out both',
      }}
    >
      <span>{props.text}</span>
      {props.source && <DataSourceTag source={props.source} className="text-[15px]" />}
    </div>
  );
}

export function ZzzMarker(props: { box: RoomBox; zIndex: number }) {
  return (
    <div className="pointer-events-none absolute font-bold text-[#cfe3ff]" style={{ left: props.box.x + props.box.w * 0.72, top: props.box.y + 6, zIndex: props.zIndex }} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="absolute"
          style={{ left: i * 14, top: -i * 14, fontSize: 20 + i * 6, animation: `zzz-float 2.4s ease-out ${i * 0.6}s infinite`, textShadow: '0 0 6px rgba(120,160,255,0.8)' }}
        >
          z
        </span>
      ))}
    </div>
  );
}

/**
 * 透明赛璐珞帧播放（契约小恶魔 idle / left / right）：
 * 严格按 cels.tsv 原始偏移 `(cel.x - origin.x, cel.y - origin.y)` 绘制到画布，不重居中；
 * 遵循 `prefers-reduced-motion: reduce`（静态展示首帧或合规末帧）。
 */
export function CelSequencePlayer(props: {
  instr: CelInstruction;
  zIndex: number;
  label: string;
  onError?(): void;
}) {
  const { instr, zIndex, label, onError } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() === true;
  const r = spriteRect(instr.binding.placement, { x: 0, y: 0, w: instr.canvas.w, h: instr.canvas.h });
  const celKey = instr.celFrames.map((f) => f.url).join('|');
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    let raf = 0;
    const frames = instr.celFrames;
    const images = frames.map((f) => {
      const img = new Image();
      img.src = f.url;
      return img;
    });
    Promise.all(images.map((img) => img.decode())).then(
      () => {
        if (cancelled) return;
        canvas.width = instr.canvas.w;
        canvas.height = instr.canvas.h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const drawFrame = (idx: number) => {
          const cel: CelFrame | undefined = frames[idx];
          const img = images[idx];
          if (!cel || !img) return;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, cel.x - instr.origin.x, cel.y - instr.origin.y);
        };

        if (reduce) {
          // 减少动态效果：循环待机定格首帧，非循环合规状态定格第 40 帧（或末帧）
          const staticIdx = instr.loop ? 0 : Math.min(40, Math.max(0, images.length - 1));
          drawFrame(staticIdx);
          return;
        }

        const start = performance.now();
        const draw = () => {
          if (cancelled) return;
          const n = Math.floor(((performance.now() - start) / 1000) * instr.fps);
          const i = instr.loop ? n % images.length : Math.min(images.length - 1, n);
          drawFrame(i);
          if (instr.loop || n < images.length - 1) {
            raf = requestAnimationFrame(draw);
          }
        };
        draw();
      },
      () => {
        if (!cancelled) onErrorRef.current?.();
      },
    );
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [celKey, instr.canvas.w, instr.canvas.h, instr.origin.x, instr.origin.y, instr.fps, instr.loop, reduce]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      data-slot={instr.binding.slotId}
      data-state={instr.binding.state}
      className="pointer-events-none absolute"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height, zIndex }}
    />
  );
}

const decodedSeqPromises = new Map<string, Promise<HTMLImageElement[]>>();
const decodedSeqSync = new Map<string, HTMLImageElement[]>();

/** 预解码并缓存整段帧序列（限 8 路并发，避免挤占底图与视频连接），切换 wake -> pull -> read 时零等待、零闪回睡姿。 */
export function preloadFrameSequence(frameUrls: readonly string[]): Promise<HTMLImageElement[]> {
  const key = frameUrls.join('|');
  const existing = decodedSeqPromises.get(key);
  if (existing) return existing;
  const images = new Array<HTMLImageElement>(frameUrls.length);
  let next = 0;
  const workerCount = Math.min(8, frameUrls.length);
  const p = Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (next < frameUrls.length) {
        const idx = next;
        next += 1;
        const img = new Image();
        img.decoding = 'async';
        img.src = frameUrls[idx] as string;
        await img.decode();
        images[idx] = img;
      }
    }),
  ).then(
    () => {
      decodedSeqSync.set(key, images);
      return images;
    },
    (err) => {
      decodedSeqPromises.delete(key);
      throw err;
    },
  );
  decodedSeqPromises.set(key, p);
  return p;
}

/** 醒来待机停留帧：第 46 帧为睁眼抬头、双爪自然搭在毯子上，不再播到第 96 帧伸爪僵停在半空。 */
export const DRAGON_WAKE_ALERT_FRAME = 46;

/** 展开阅读的停留帧序号（read-timeline.json：第 64 帧为睁大眼睛展读星光卷轴）。 */
export const DRAGON_READ_OPEN_FRAME = 64;

/** 合上卷轴的末帧序号（与归卷 WebM 第 0 帧像素级衔接）。 */
export const DRAGON_READ_CLOSED_FRAME = 140;

/**
 * 帧序列播放（小肥龙 wake / pull / read / read_hold）：
 * - 复用模块级预解码缓存，状态切换零闪回；
 * - 全部帧解码并绘制首帧后触发 `onReady(true)`，消除双龙/双筐同框；
 * - 支持 `startFrame` / `stopAtFrame`（如 read 0→64 展读、64→140 合卷）与 `staticFrameIndex`；
 * - 支持按 `scale` 缩放显示尺寸（canvas 位图保持原分辨率以保清晰）；
 * - 遵循 `prefers-reduced-motion: reduce`，解码失败触发 `onError`。
 */
export function FrameSequencePlayer(props: {
  frameUrls: readonly string[];
  fps: number;
  placement: RoomPoint;
  scale?: number;
  loop?: boolean;
  flipX?: boolean;
  holdLastFrame: boolean;
  startFrame?: number;
  stopAtFrame?: number;
  staticFrameIndex?: number;
  zIndex: number;
  onReady?(ready: boolean): void;
  onComplete?(): void;
  onError?(): void;
}) {
  const frameKey = props.frameUrls.join('|');
  const cachedSync = decodedSeqSync.get(frameKey);
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() === true;
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(() => {
    const first = cachedSync?.[0];
    return first ? { w: first.naturalWidth, h: first.naturalHeight } : null;
  });
  const [visible, setVisible] = useState(() => Boolean(cachedSync));

  const imagesRef = useRef<HTMLImageElement[] | null>(cachedSync ?? null);
  const holdRef = useRef(props.holdLastFrame);
  holdRef.current = props.holdLastFrame;
  const staticFrameRef = useRef(props.staticFrameIndex);
  staticFrameRef.current = props.staticFrameIndex;
  const startFrameRef = useRef(props.startFrame ?? 0);
  startFrameRef.current = props.startFrame ?? 0;
  const stopAtRef = useRef(props.stopAtFrame);
  stopAtRef.current = props.stopAtFrame;
  const onReadyRef = useRef(props.onReady);
  onReadyRef.current = props.onReady;
  const onCompleteRef = useRef(props.onComplete);
  onCompleteRef.current = props.onComplete;
  const onErrorRef = useRef(props.onError);
  onErrorRef.current = props.onError;

  const scale = props.scale ?? 1;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    let raf = 0;

    const startPlayback = (images: HTMLImageElement[]) => {
      if (cancelled) return;
      const first = images[0];
      if (!first) return;
      imagesRef.current = images;
      if (canvas.width !== first.naturalWidth) canvas.width = first.naturalWidth;
      if (canvas.height !== first.naturalHeight) canvas.height = first.naturalHeight;
      setNatSize({ w: first.naturalWidth, h: first.naturalHeight });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const firstAllowed = Math.max(0, Math.min(images.length - 1, startFrameRef.current));
      const lastAllowed = Math.max(firstAllowed, Math.min(images.length - 1, stopAtRef.current ?? images.length - 1));
      const span = lastAllowed - firstAllowed + 1;
      const drawFrame = (idx: number) => {
        const clamped = Math.max(0, Math.min(images.length - 1, idx));
        const img = images[clamped];
        if (!img) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
      };

      if (staticFrameRef.current !== undefined) {
        drawFrame(staticFrameRef.current);
        setVisible(true);
        onReadyRef.current?.(true);
        return;
      }

      if (reduce) {
        const idx = holdRef.current ? lastAllowed : firstAllowed;
        drawFrame(idx);
        setVisible(true);
        onReadyRef.current?.(true);
        return;
      }

      const start = performance.now();
      let signaledReady = false;
      let signaledComplete = false;
      const draw = () => {
        if (cancelled) return;
        if (staticFrameRef.current !== undefined) {
          drawFrame(staticFrameRef.current);
          if (!signaledReady) {
            signaledReady = true;
            setVisible(true);
            onReadyRef.current?.(true);
          }
          return;
        }
        const n = Math.floor(((performance.now() - start) / 1000) * props.fps);
        const i = props.loop ? firstAllowed + (n % span) : Math.min(lastAllowed, firstAllowed + n);
        drawFrame(i);
        if (!signaledReady) {
          signaledReady = true;
          setVisible(true);
          onReadyRef.current?.(true);
        }
        if (props.loop || firstAllowed + n < lastAllowed) {
          raf = requestAnimationFrame(draw);
        } else if (!signaledComplete) {
          signaledComplete = true;
          onCompleteRef.current?.();
        }
      };
      draw();
    };

    const readyImages = decodedSeqSync.get(frameKey);
    if (readyImages) {
      startPlayback(readyImages);
    } else {
      imagesRef.current = null;
      setVisible(false);
      onReadyRef.current?.(false);
      preloadFrameSequence(props.frameUrls).then(
        (images) => startPlayback(images),
        () => {
          if (!cancelled) {
            setVisible(false);
            onReadyRef.current?.(false);
            onErrorRef.current?.();
          }
        },
      );
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [frameKey, props.fps, props.loop, props.startFrame, props.stopAtFrame, reduce]);

  // 同一序列内状态切到 read_hold 或 reduce 模式更新静态帧时，直接定格目标帧而不重解码
  useEffect(() => {
    const canvas = ref.current;
    const images = imagesRef.current;
    if (!canvas || !images || images.length === 0) return;
    if (!reduce && props.staticFrameIndex === undefined) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const idx =
      props.staticFrameIndex !== undefined
        ? Math.min(images.length - 1, Math.max(0, props.staticFrameIndex))
        : props.holdLastFrame
          ? images.length - 1
          : 0;
    const img = images[idx];
    if (!img) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
  }, [reduce, props.staticFrameIndex, props.holdLastFrame]);

  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute"
      style={{
        left: props.placement.x,
        top: props.placement.y,
        width: natSize ? natSize.w * scale : undefined,
        height: natSize ? natSize.h * scale : undefined,
        transform: props.flipX ? 'scaleX(-1)' : undefined,
        visibility: visible ? 'visible' : 'hidden',
        zIndex: props.zIndex,
      }}
    />
  );
}

export interface CharacterViewProps {
  fishOutfit?: FishDeliveryKind;
  idleMotion?: boolean;
  clickMotion?: ()=>void;
  state: CharacterStateId;
  /** 当前步骤开始以来的毫秒数，驱动帧与 CSS 动作 */
  stepElapsedMs: number;
  /** 变化时重启 CSS 动作 */
  animKey: string;
  bubbleText?: string;
  bubbleSource?: DataSource;
  zzz?: boolean;
  hidden?: boolean;
  /** Show the scene-owned reaction sprite, keeping status bubbles and z-order. */
  bodyOverride?: ReactNode;
  /** Keep status clear of a wide effect in a scene-owned clip. */
  bubbleOffsetX?: number;
  frameOverride?: { start?: number; stop?: number; staticFrame?: number };
  onInstruction?(instr: RenderInstruction): void;
  onSequenceReady?(ready: boolean): void;
  onSequenceComplete?(): void;
  children?: ReactNode;
}

export function bindingBox(binding: StateBinding): RoomBox {
  return binding.box;
}

/** 按 RenderInstruction 渲染一个角色挂载位，并叠加气泡与 Zzz。 */
export function CharacterView(props: CharacterViewProps) {
  const binding = bindingFor(props.state);
  const ids = binding.motion ? [binding.sourceId, binding.motion.sourceId] : [binding.sourceId];
  const { lookup, validity } = useAssets(ids);
  const { t } = useI18n();
  const instr = resolveRender(binding, lookup, validity);
  const { onInstruction, onSequenceReady } = props;

  const seqKey = instr.kind === 'sequence' ? instr.frameUrls.join('|') : '';
  const celKey = instr.kind === 'cels' ? instr.celFrames.map((f) => f.url).join('|') : '';
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [seqErrorKey, setSeqErrorKey] = useState<string | null>(null);
  const [celErrorKey, setCelErrorKey] = useState<string | null>(null);

  const seqError = instr.kind === 'sequence' && seqErrorKey === seqKey;
  const seqCached = instr.kind === 'sequence' && decodedSeqSync.has(seqKey);
  const seqReady = instr.kind === 'sequence' && (readyKey === seqKey || seqCached) && !seqError;
  const celError = instr.kind === 'cels' && celErrorKey === celKey;

  const handleSeqReady = useCallback(
    (ready: boolean) => {
      setReadyKey(ready ? seqKey : null);
    },
    [seqKey],
  );
  const handleSeqError = useCallback(() => {
    setSeqErrorKey(seqKey);
    setReadyKey(null);
  }, [seqKey]);
  const handleCelError = useCallback(() => {
    setCelErrorKey(celKey);
  }, [celKey]);

  useEffect(() => {
    onInstruction?.(instr);
  }, [onInstruction, instr]);

  useEffect(() => {
    onSequenceReady?.(seqReady);
  }, [onSequenceReady, seqReady]);

  if (props.hidden) return null;

  let anchorOverride: RoomPoint | undefined;
  let zIndex: number = binding.layer === 'behind_occluder' ? Z.behindOccluder : Z.characters;
  if (binding.entrance) {
    const progress = props.stepElapsedMs / INTRO_MS;
    anchorOverride = entranceAnchor(progress);
    zIndex = progress < FISH_ENTRANCE_BEHIND_UNTIL ? Z.behindOccluder : Z.characters;
  }
  const label = `${t(`char.${binding.character}`)} · ${t(`state.${binding.state}`)}`;
  const box = binding.box;

  let body: ReactNode = null;
  switch (instr.kind) {
    case 'loading':
      body = null;
      break;
    case 'pose_placeholder':
      body = <PosePlaceholder slotId={instr.slotId} character={instr.character} state={instr.state} box={instr.box} zIndex={zIndex} />;
      break;
    case 'sprite':
      body = <SpriteView instr={instr} elapsedMs={props.stepElapsedMs} anchorOverride={anchorOverride} zIndex={zIndex} cssKey={props.animKey} label={label} fishOutfit={props.fishOutfit} idleMotion={props.idleMotion} clickMotion={props.clickMotion} />;
      break;
    case 'cels':
      body = celError ? (
        <PosePlaceholder slotId={instr.binding.slotId} character={instr.binding.character} state={instr.binding.state} box={instr.binding.box} zIndex={zIndex} />
      ) : (
        <CelSequencePlayer instr={instr} zIndex={zIndex} label={label} onError={handleCelError} />
      );
      break;
    case 'motion_placeholder':
      body = (
        <>
          <SpriteView instr={instr.base} elapsedMs={props.stepElapsedMs} zIndex={zIndex} cssKey={props.animKey} label={label} />
          <MotionPlaceholderBadge slotId={instr.slotId} box={box} zIndex={Z.bubbles} />
        </>
      );
      break;
    case 'sequence':
      if (seqError) {
        body = (
          <>
            <SpriteView instr={instr.base} elapsedMs={props.stepElapsedMs} zIndex={zIndex} cssKey={props.animKey} label={label} />
            <MotionPlaceholderBadge slotId={instr.base.binding.slotId} box={box} zIndex={Z.bubbles} />
          </>
        );
      } else {
        const hideBase = instr.hideSprite === true && seqReady;
        body = (
          <>
            {!hideBase && <SpriteView instr={instr.base} elapsedMs={props.stepElapsedMs} zIndex={zIndex} cssKey={props.animKey} label={label} />}
            <FrameSequencePlayer
              frameUrls={instr.frameUrls}
              fps={instr.fps}
              placement={instr.placement}
              scale={instr.scale}
              loop={instr.loop}
              flipX={instr.flipX}
              holdLastFrame={instr.holdLastFrame}
              startFrame={props.frameOverride?.start}
              stopAtFrame={
                props.frameOverride?.stop !== undefined
                  ? props.frameOverride.stop
                  : props.state === 'dragon.awake'
                    ? DRAGON_WAKE_ALERT_FRAME
                    : props.state === 'dragon.read'
                      ? DRAGON_READ_OPEN_FRAME
                      : undefined
              }
              staticFrameIndex={
                props.frameOverride?.staticFrame !== undefined
                  ? props.frameOverride.staticFrame
                  : props.state === 'dragon.read_hold'
                    ? DRAGON_READ_OPEN_FRAME
                    : undefined
              }
              zIndex={zIndex + 1}
              onReady={handleSeqReady}
              onComplete={props.onSequenceComplete}
              onError={handleSeqError}
            />
          </>
        );
      }
      break;
  }

  if (props.bodyOverride !== undefined) body = props.bodyOverride;
  const showMotionPlaceholder = props.bodyOverride === undefined && (instr.kind === 'motion_placeholder' || (instr.kind === 'sequence' && seqError));
  const bubbleBox = { ...box, x: box.x + (props.bubbleOffsetX ?? 0), y: box.y - (showMotionPlaceholder ? 44 : 0) };
  return (
    <>
      {body}
      {props.zzz && <ZzzMarker box={box} zIndex={Z.bubbles} />}
      {props.bubbleText && <Bubble text={props.bubbleText} source={props.bubbleSource} box={bubbleBox} zIndex={Z.bubbles} animKey={props.animKey} />}
      {props.children}
    </>
  );
}

export const STYLE_HIDDEN: CSSProperties = { display: 'none' };
