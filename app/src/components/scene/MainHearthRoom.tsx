import { BOOKSHELF_PORTAL, HOTSPOTS, IMP_BOX, OCCLUDERS, ROOM_POINTS, shelfRibbonSlot, type RoomBox } from '../../assets/layout';
import { bindingFor, sceneSlot } from '../../assets/state-bindings';
import { deskScroll, listScrolls, shelfScrolls } from '../../engine/archive/archive-query';
import {
  activeEffects,
  activePropMotions,
  INTRO_MS,
  poseAt,
  type CharacterBoard,
  type PerformanceScript,
  type StagedCharacter,
} from '../../engine/characters/scripts';
import type { CharacterStateId, RoomPointId } from '../../engine/characters/states';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineCommands, useEngineSnapshot, usePerformanceElapsed } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { CharacterView, Z } from './characters';
import { BaseLayer, OccluderLayer } from './layers';
import { BurnEffect, ChimneySpark, Effect, Embers, FireGlow, FlyingPaper, PaperView, RainWindow } from './vfx';
import { HallWeather } from './HallWeather';
import { HintBubble } from './HintBubble';
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { FishPotReaction, fishPotFrame, isPotPerformance, useFishPotAtlas } from './FishPotReaction';
import { useIdleMotion } from './IdleAnimations';
import { ChimneyReturnRoomLayer } from './ChimneyReturn';
import type { ReturnFrame } from './chimney-return';

interface StepInfo {
  atMs: number;
  durationMs: number;
  bubbleKey?: string;
}

/** 某角色在 elapsed 时刻所处的步骤（最近开始的那一步）。 */
function stepOf(script: PerformanceScript | undefined, ch: StagedCharacter, elapsed: number): StepInfo | null {
  if (!script) return null;
  let best: StepInfo | null = null;
  for (const s of script.steps) {
    if (s.character === ch && s.atMs <= elapsed && (!best || s.atMs >= best.atMs)) {
      best = { atMs: s.atMs, durationMs: s.durationMs, bubbleKey: s.pose.bubbleKey };
    }
  }
  return best;
}

function pointBox(id: RoomPointId): RoomBox {
  const p = ROOM_POINTS[id];
  return { x: p.x - 30, y: p.y - 30, w: 60, h: 60 };
}

export function MainHearthRoom(props: { returnFrame?: ReturnFrame | null; desktopAway?: boolean; hideHotspots?: boolean; externalImp?: boolean; hideFishForAttention?:boolean; suppressFoxRest?:boolean } = {}) {
  const returnFrame = props.returnFrame ?? null;
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const ui = useUi();
  const { t,lang } = useI18n();
  const elapsed = usePerformanceElapsed();
  const reducedMotion = useReducedMotion() === true;
  const quiet = snap.pomodoro.mode === 'focus' && snap.focusQuiet;
  const reactionReadyAt = useFishPotAtlas(!reducedMotion);

  const cur = snap.current;
  const script = cur?.script;
  const fishOutfit = cur?.deliveryKind;
  const board: CharacterBoard = cur ? poseAt(cur.boardBefore, cur.script, elapsed) : snap.board;
  const perfKey = cur ? `${cur.eventId}@${cur.startedAt}` : 'rest';
  const source = cur?.record.dataSource;
  const grokIdle = useIdleMotion(!!props.desktopAway || !!returnFrame || snap.rooftopActive || !!cur || (snap.pomodoro.mode === 'focus' && snap.focusQuiet));

  const [grokClick, setGrokClick] = useState(false);
  const stopGrokClick = useCallback(()=>setGrokClick(false),[]);
  const peekGrok = useCallback(()=>{if(grokIdle)setGrokClick(true);},[grokIdle]);
  useEffect(()=>{
    window.addEventListener('hearth:grok-peek', peekGrok);
    return ()=>window.removeEventListener('hearth:grok-peek',peekGrok);
  },[peekGrok]);
  useEffect(()=>{
    if(!grokIdle){ stopGrokClick();return; }
    if(!grokClick)return;
    const timeout=window.setTimeout(stopGrokClick,3500);
    return ()=>window.clearTimeout(timeout);
  },[grokIdle,grokClick,stopGrokClick]);

  const view = (ch: StagedCharacter) => {
    const pose = board[ch];
    const step = stepOf(script, ch, elapsed);
    const inStep = step !== null && elapsed < step.atMs + step.durationMs;
    return {
      state: pose.state as CharacterStateId,
      pose,
      step,
      stepElapsed: step ? elapsed - step.atMs : elapsed,
      animKey: step ? `${perfKey}:${ch}:${step.atMs}` : `rest:${pose.state}`,
      bubbleText: inStep && step?.bubbleKey ? t(step.bubbleKey) : undefined,
    };
  };
  const fish = view('fish');
  const zh = lang.startsWith('zh');
  const fishBubble = fish.bubbleText && cur?.record.event.type === 'research.completed'
    ? fishOutfit==='pytorch' ? (zh?'训练完成':'Training completed')
      : fishOutfit==='mixed' ? (zh?'专注成果送达':'Focus results delivered') : fish.bubbleText
    : fish.bubbleText;
  const penguin = view('penguin');
  const imp = view('imp');
  const claude = view('claude');
  // research.started 之后小肥鱼不在房间内，直到她再次入场或回到默认状态（Requirement 12.2）；
  // 出门跑屋顶、或已钻进烟囱还没开始返场时也不在（rooftop-run-chimney-return Requirement 1.5）
  const returning = fish.state === 'fish.chimney_return' || returnFrame !== null;
  const fishOut = props.hideFishForAttention || props.desktopAway || (fish.state === 'fish.leaving' && fish.step === null) || (snap.fishAway && !returning) || returning;

  const isTapState = fish.state === 'fish.tap_pot';
  const potStep = isTapState && isPotPerformance(cur?.record.event.type)
    && fish.step !== null && fish.stepElapsed < fish.step.durationMs;
  // If a performance arrived before the preload, keep the original visual
  // for this entire event rather than changing sprites in the middle of the cue.
  const playPot = potStep && !fishOut && !quiet && !reducedMotion
    && reactionReadyAt !== null && cur !== null && reactionReadyAt <= cur.startedAt;
  const fishShownState = isTapState && !potStep ? 'fish.idle' : fish.state;
  const potFrame = playPot ? fishPotFrame(fish.stepElapsed, fish.step!.durationMs) : 0;

  const boxOf = (ch: StagedCharacter) => bindingFor(board[ch].state as CharacterStateId).box;
  const effects = script ? activeEffects(script, elapsed) : [];
  const flights = script ? activePropMotions(script, elapsed) : [];
  const flyingProps = new Set(flights.map((f) => f.prop));

  const scrolls = listScrolls(snap.archive);
  const shelf = shelfScrolls(scrolls, snap.played).slice(0, 8);
  const desk = deskScroll(scrolls, snap.played);
  const guarding = snap.fox === 'fox.guard_hearth';
  const foxResting=snap.connection.mode===null&&!props.suppressFoxRest&&!props.desktopAway&&!returnFrame&&!snap.rooftopActive;
  const fishBinding = bindingFor(fish.state);
  const fishEntering = fishBinding.entrance === true && fish.stepElapsed < INTRO_MS;
  // A stable landing pose for outfit handoffs when motion is reduced. The
  // existing gentle chimney-return path already honors this setting.
  const fishVisualElapsed=fishOutfit&&reducedMotion?(fishBinding.entrance?INTRO_MS:0):fish.stepElapsed;

  return (
    <div className="absolute inset-0 overflow-hidden" data-scene="main">
      <BaseLayer slot={sceneSlot('slot.scene.main.base')} />
      <FireGlow dimmed={guarding} />
      <Embers dimmed={guarding} />
      {props.hideHotspots ? <HallWeather still={reducedMotion || quiet || !!returnFrame || snap.rooftopActive}/> : <RainWindow />}

      {/* 前景遮挡层：同一张底图裁切 */}
      <OccluderLayer slot={sceneSlot('slot.scene.main.base')} polygon={OCCLUDERS.fireplaceFrame} id="fireplace-frame" zIndex={Z.occluder} />
      <OccluderLayer slot={sceneSlot('slot.scene.main.base')} polygon={OCCLUDERS.chairFront} id="chair-front" zIndex={Z.occluder} />

      {/* 角色：Grok 静卧窗边坐垫（不响应研究事件），企鹅在红椅，小肥鱼在炉前，小恶魔在右侧阴影，Claude 大小姐在右侧扶手椅阅读/审稿，小z狐守夜/看炉 */}
      <CharacterView state="grok.sleep" stepElapsedMs={0} animKey="grok:sleep" zzz={false} idleMotion={grokIdle} clickMotion={grokIdle&&grokClick?stopGrokClick:undefined} />
      <CharacterView state={penguin.state} stepElapsedMs={penguin.stepElapsed} animKey={penguin.animKey} bubbleText={penguin.bubbleText} bubbleSource={source} zzz={penguin.pose.zzz} />
      <CharacterView state={fishShownState} stepElapsedMs={isTapState&&(quiet||reducedMotion)?0:fishVisualElapsed} fishOutfit={fishOutfit}
        animKey={fish.animKey} bubbleText={fishBubble} bubbleSource={source} hidden={fishOut}
        bodyOverride={playPot?<FishPotReaction frame={potFrame}/>:undefined} bubbleOffsetX={playPot?160:undefined} />
      {!props.externalImp&&<CharacterView state={imp.state} stepElapsedMs={imp.stepElapsed} animKey={imp.animKey} bubbleText={imp.bubbleText} bubbleSource={source} zzz={imp.pose.zzz} />}
      <CharacterView state={claude.state} stepElapsedMs={claude.stepElapsed} animKey={claude.animKey} bubbleText={claude.bubbleText} bubbleSource={source} />
      <CharacterView state={snap.fox} stepElapsedMs={0} animKey={`fox:${snap.fox}`} zzz={!guarding} />

      {/* 道具：飞行中的手稿与静止在手里/膝上的手稿 */}
      {flights.map((f) => (
        <FlyingPaper
          key={`${perfKey}:${f.prop}:${f.atMs}`}
          from={ROOM_POINTS[f.from]}
          to={ROOM_POINTS[f.to]}
          progress={(elapsed - f.atMs) / f.durationMs}
          stamped={f.prop === 'paper.stamped'}
          intoFire={f.to === 'firebox'}
        />
      ))}
      {!fishOut && !fishEntering && !fishOutfit && fish.pose.props?.includes('paper.manuscript') && !flyingProps.has('paper.manuscript') && (
        <PaperView at={ROOM_POINTS.fish_hand} />
      )}
      {penguin.pose.props?.includes('paper.manuscript') && !flyingProps.has('paper.manuscript') && <PaperView at={ROOM_POINTS.penguin_lap} rotate={6} />}

      {/* 演出特效 */}
      {effects.filter(e=>(!props.externalImp||e.anchor!=='imp') && !(e.anchor==='fish'&&e.vfx==='steam'&&(playPot||fishOut||quiet||reducedMotion))).map((e) =>
        e.vfx === 'burn' ? (
          <BurnEffect key={`${perfKey}:burn`} at={ROOM_POINTS.firebox} durationMs={e.durationMs} />
        ) : (
          <Effect
            key={`${perfKey}:${e.vfx}:${e.atMs}`}
            vfx={e.vfx}
            anchorBox={typeof e.anchor === 'string' && (e.anchor === 'fish' || e.anchor === 'penguin' || e.anchor === 'imp' || e.anchor === 'claude') ? boxOf(e.anchor) : pointBox(e.anchor as RoomPointId)}
            durationMs={e.durationMs}
            label={t(`state.${board[(e.anchor === 'fish' || e.anchor === 'penguin' || e.anchor === 'imp' || e.anchor === 'claude' ? e.anchor : 'fish') as StagedCharacter].state}`)}
          />
        ),
      )}
      {snap.chimneySpark && <ChimneySpark />}
      {returning && returnFrame && <ChimneyReturnRoomLayer frame={returnFrame} fishOutfit={fishOutfit} />}
      {guarding && props.hideHotspots && <FoxSign/>}
      {foxResting && <FoxRestSign/>}

      {/* 热点：顶部档案馆入口按钮（保留键盘与 Requirement 1.3 直达） */}
      {!props.hideHotspots && <>
      <button type="button" className="hotspot focus-ring"
        style={{...boxStyle({x:349,y:646,w:140,h:140}),zIndex:Z.hotspots}}
        aria-label={t('scene.grokPeek')} onClick={peekGrok} />
      <button
        type="button"
        className="scene-ui parchment focus-ring absolute flex items-center justify-center rounded-xl text-[24px] font-bold tracking-wide"
        style={{ ...boxStyle(HOTSPOTS.archiveEntrance), zIndex: Z.hotspots }}
        onClick={() => cmd.requestScene('archive')}
      >
        {t('scene.archiveEntrance')}
      </button>
      <button
        type="button"
        className="hotspot focus-ring"
        style={{ ...boxStyle(HOTSPOTS.deskManuscript), zIndex: Z.hotspots }}
        aria-label={t('scene.desk')}
        title={t('scene.desk')}
        onClick={() => {
          if (desk) ui.openDrawer(desk.record.event.event_id, 'scene');
          else ui.showHint('scene.noRecords', HOTSPOTS.deskManuscript.x + 75, HOTSPOTS.deskManuscript.y);
        }}
      />

      {/* 右侧书架星光传送门：点击穿过书架进入档案室；已收录丝带位于 zIndex + 1 上层且阻止冒泡 */}
      <button
        type="button"
        className="bookshelf-portal-hotspot group focus-ring absolute cursor-pointer rounded-2xl bg-transparent"
        style={{ ...boxStyle(HOTSPOTS.bookshelf), zIndex: Z.hotspots }}
        aria-label={t('scene.bookshelfPortal')}
        title={t('scene.bookshelfPortalHint')}
        onClick={() => cmd.requestScene('archive')}
      >
        <span
          aria-hidden
          className="bookshelf-portal-orb pointer-events-none absolute rounded-full"
          style={{
            left: BOOKSHELF_PORTAL.cx - HOTSPOTS.bookshelf.x,
            top: BOOKSHELF_PORTAL.cy - HOTSPOTS.bookshelf.y,
            width: BOOKSHELF_PORTAL.r * 2,
            height: BOOKSHELF_PORTAL.r * 2,
          }}
        />
        <span
          aria-hidden
          className="scene-ui archive-roompoint-pill pointer-events-none absolute -translate-x-1/2 flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[17px] font-semibold tracking-wide opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{
            left: BOOKSHELF_PORTAL.cx - HOTSPOTS.bookshelf.x,
            top: BOOKSHELF_PORTAL.cy - HOTSPOTS.bookshelf.y + 44,
          }}
        >
          <span className="inline-flex h-4 w-4 rotate-45 items-center justify-center border border-[#ffe09a] bg-[#2f2030]">
            <span className="h-1.5 w-1.5 bg-[#fff2c2]" />
          </span>
          <span>{t('scene.bookshelfPortal')}</span>
        </span>
      </button>

      {shelf.map((s, i) => {
        const p = shelfRibbonSlot(i);
        const title = s.record.event.artifact?.title ?? '';
        return (
          <button
            key={s.key}
            type="button"
            className="focus-ring absolute rounded-b-md border-2 border-[#5b1418] bg-[#b3262d] shadow-[0_0_12px_rgba(255,200,120,0.6)] hover:brightness-125"
            style={{ left: p.x, top: p.y, width: 26, height: 64, zIndex: Z.hotspots + 1 }}
            aria-label={t('scene.shelfRibbon', { title })}
            title={t('scene.shelfRibbon', { title })}
            onClick={(e) => {
              e.stopPropagation();
              ui.openDrawer(s.record.event.event_id, 'scene');
            }}
          />
        );
      })}

      <button
        type="button"
        className="hotspot focus-ring"
        style={{ ...boxStyle(IMP_BOX), zIndex: Z.hotspots }}
        aria-label={t('scene.imp')}
        title={t('scene.imp')}
        onClick={() => ui.setImpPanelOpen(true)}
      />
      {guarding && <FoxSign onOpen={() => ui.setConnPanelOpen(true)} />}
      </>}
      {ui.hint && <HintBubble hint={ui.hint} />}
    </div>
  );
}

function boxStyle(b: RoomBox): React.CSSProperties {
  return { left: b.x, top: b.y, width: b.w, height: b.h };
}

function FoxRestSign() {
  const { lang }=useI18n();
  const box=bindingFor('fox.sleep_aside').box;
  return <span data-fox-rest-sign className="pointer-events-none absolute whitespace-nowrap rounded-md border border-[#bb9767] px-3 py-1 text-[19px] font-bold text-[#fff2cc]"
    style={{
      left:box.x+box.w*.30,top:box.y+box.h*.72,zIndex:Z.frontVfx,
      transform:'translateX(-50%) rotate(-8deg)',
      background:'linear-gradient(135deg,#6d4a33,#442d23)',
      boxShadow:'inset 0 0 0 2px #cfaf7a35,0 2px 3px #241811a0',
      textShadow:'0 1px 2px #271810',
    }}>{lang.startsWith('zh')?'休息中':'Resting'}</span>;
}

/** 木牌：叠加在小z狐上的双语 HTML 按钮，素材里没有木牌，不画假木牌（Requirement 6.6）。 */
function FoxSign(props: { onOpen?(): void }) {
  const { t } = useI18n();
  const box = bindingFor('fox.guard_hearth').box;
  // 木牌立在小z狐身前的地毯上，不压住角色气泡上的 Data_Source 标签

  const style={ left: box.x + box.w * 0.5, top: box.y + box.h + 2, zIndex: Z.hotspots, transform: 'translateX(-50%) rotate(-4deg)' };
  const className="scene-ui parchment focus-ring absolute -translate-x-1/2 rounded-lg px-4 py-1.5 text-[24px] font-bold";
  if(!props.onOpen)return <span data-fox-guard-sign aria-hidden="true" className={className+' pointer-events-none'} style={style}>{t('fox.sign')}</span>;
  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-label={t('fox.signAria')}
      onClick={props.onOpen}
    >
      {t('fox.sign')}
    </button>
  );
}
