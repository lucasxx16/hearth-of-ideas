import { useCallback, useEffect, useMemo, useState } from 'react';
import { ASSET_SOURCES, frameUrls, type AssetSourceId } from '../../assets/asset-sources';
import { HOTSPOTS, type RoomBox } from '../../assets/layout';
import type { RenderInstruction } from '../../assets/resolve';
import { sceneSlot } from '../../assets/state-bindings';
import { CHEST_MEDIA_URLS } from '../../engine/characters/chest-cycle';
import { dragonPose } from '../../engine/characters/dragon';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssets } from '../../react/assets-context';
import { useEngineCommands, useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import {
  CharacterView,
  DRAGON_READ_CLOSED_FRAME,
  DRAGON_READ_OPEN_FRAME,
  DRAGON_WAKE_ALERT_FRAME,
  preloadFrameSequence,
  Z,
  ZzzMarker,
} from './characters';
import { DragonChestOverlay } from './DragonChestOverlay';
import { DragonIdleFire, useIdleMotion } from './IdleAnimations';
import { DragonRollOverlay, type RollDirection } from './DragonRollOverlay';
import { DragonScrollReturnOverlay } from './DragonScrollReturnOverlay';
import { BaseLayer, isBaseImageDecoded, preloadBaseImage } from './layers';
import { DustMotes, LampGlow, SkylightStars } from './vfx';
import { HintBubble } from './HintBubble';

function boxStyle(b: RoomBox): React.CSSProperties {
  return { left: b.x, top: b.y, width: b.w, height: b.h };
}

/** 菱形星光路标图标 + 暗梅金铭牌，呼应 Hearth-Archive-UI-Design 视觉语言。 */
export function RoomPointMarker(props: { label: string; icon: 'scroll' | 'chest' | 'flame' | 'back' }) {
  return (
    <span className="scene-ui pointer-events-none inline-flex items-center gap-2.5 whitespace-nowrap">
      <span className="archive-roompoint-diamond inline-flex h-8 w-8 shrink-0 rotate-45 items-center justify-center rounded-[5px] text-[#ffe29e]">
        <span className="-rotate-45 flex items-center justify-center">
          {props.icon === 'scroll' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 3h13a3 3 0 0 1 3 3v1H8V6a3 3 0 0 0-3-3Zm0 0a2.5 2.5 0 0 0-2.5 2.5V8H5m3-1v11a3 3 0 0 0 3 3h7a3 3 0 0 0 3-3h-8a2 2 0 0 1-2-2" />
              <path d="M11 11h5M11 14h4" />
            </svg>
          )}
          {props.icon === 'chest' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2H3Z" />
              <path d="M3 10v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8" />
              <path d="M10 10v4h4v-4" />
            </svg>
          )}
          {props.icon === 'flame' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3c2.5 3.5 5 6.2 5 10a5 5 0 1 1-10 0c0-2.5 1.2-4.6 3-6.5.2 1.6 1 2.7 2 3.5-.5-2.2 0-4.6 0-7Z" />
            </svg>
          )}
          {props.icon === 'back' && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m14 6-6 6 6 6" />
            </svg>
          )}
        </span>
      </span>
      <span className="archive-roompoint-pill rounded-full px-3.5 py-1 text-[18px] font-semibold tracking-wide">{props.label}</span>
    </span>
  );
}

const ARCHIVE_PRIORITY_IDS: readonly AssetSourceId[] = [
  'src.room.archive',
  'src.room.archive_no_chest',
  'src.room.archive_no_left_basket',
  'src.dragon.chest_open_end',
  'src.dragon.chest_close_end',
  'src.dragon.wake',
];

const ARCHIVE_SCROLL_IDS: readonly AssetSourceId[] = ['src.dragon.pull', 'src.dragon.read'];
const EMPTY_IDS: readonly AssetSourceId[] = [];

function usePinnedBaseImage(url: string, enabled: boolean): boolean {
  const [ready, setReady] = useState(() => isBaseImageDecoded(url));
  useEffect(() => {
    if (!enabled) return;
    if (isBaseImageDecoded(url)) {
      setReady(true);
      return;
    }
    let cancelled = false;
    void preloadBaseImage(url).then(
      () => {
        if (!cancelled) setReady(true);
      },
      () => {
        if (!cancelled) setReady(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url, enabled]);
  return ready;
}

export function ArchiveRoom(props: { desktopOverlay?: boolean; archiveOnly?: boolean; hideHotspots?: boolean } = {}) {
  const cmd = useEngineCommands();
  const snap = useEngineSnapshot();
  const ui = useUi();
  const { t } = useI18n();
  const pose = dragonPose('archive', ui.dragon);
  const quietIdle = useIdleMotion(!!snap.current || (snap.pomodoro.mode === 'focus' && snap.focusQuiet));
  const [wantsSwap, setWantsSwap] = useState(false);
  const [seqReady, setSeqReady] = useState(false);
  const [scrollReturnVisualReady, setScrollReturnVisualReady] = useState(false);
  const [rollVisualReady, setRollVisualReady] = useState(false);

  // 严格分层懒加载：先将三张底图常驻内存并解码，再按需后台预热 238 帧 pull/read，绝不挤占通道
  const { lookup } = useAssets(ARCHIVE_PRIORITY_IDS);
  const platesOk =
    lookup('src.room.archive_no_chest')?.status === 'ok' &&
    lookup('src.room.archive_no_left_basket')?.status === 'ok';
  const rolling = ui.dragon === 'rolling_right' || ui.dragon === 'rolling_left';
  const loadScrollAssets = platesOk && !rolling && (ui.chest.phase === 'idle' || (ui.dragon !== 'idle' && ui.dragon !== 'settled'));
  const { lookup: scrollLookup } = useAssets(loadScrollAssets ? ARCHIVE_SCROLL_IDS : EMPTY_IDS);

  usePinnedBaseImage('/assets/rooms/archive.png', lookup('src.room.archive')?.status === 'ok');
  usePinnedBaseImage(CHEST_MEDIA_URLS.closeEndImage, true);
  usePinnedBaseImage(CHEST_MEDIA_URLS.openEndImage, true);
  const noChestDecoded = usePinnedBaseImage('/assets/rooms/archive-no-chest.png', lookup('src.room.archive_no_chest')?.status === 'ok');
  const noLeftBasketDecoded = usePinnedBaseImage(
    '/assets/rooms/archive-no-left-basket.png',
    lookup('src.room.archive_no_left_basket')?.status === 'ok',
  );

  useEffect(() => {
    if (lookup('src.dragon.wake')?.status === 'ok') {
      void preloadFrameSequence(frameUrls(ASSET_SOURCES['src.dragon.wake'])).catch(() => undefined);
    }
  }, [lookup]);

  useEffect(() => {
    if (!loadScrollAssets) return;
    for (const id of ARCHIVE_SCROLL_IDS) {
      if (scrollLookup(id)?.status === 'ok') {
        void preloadFrameSequence(frameUrls(ASSET_SOURCES[id])).catch(() => undefined);
      }
    }
  }, [loadScrollAssets, scrollLookup]);

  const handleInstruction = useCallback((instr: RenderInstruction) => {
    const next = instr.kind === 'sequence' && instr.swapBaseTo === 'src.room.archive_no_left_basket';
    setWantsSwap((prev) => (prev === next ? prev : next));
  }, []);

  const rollDirection: RollDirection | null =
    ui.chest.phase === 'idle'
      ? ui.dragon === 'rolling_right'
        ? 'right'
        : ui.dragon === 'rolling_left'
          ? 'left'
          : null
      : null;
  const rollActive = rollDirection !== null && rollVisualReady;
  // 从右箱窝开始向左滚时，在首帧解码前的瞬间绝不闪回左侧旧龙
  const hideLeftDragonForRoll = rollActive || rollDirection === 'left';

  const scrollReturnWanted = ui.chest.phase === 'idle' && ui.dragon === 'returning_scroll';
  const scrollReturnActive = scrollReturnWanted && scrollReturnVisualReady && noLeftBasketDecoded;

  // 三张档案室底图（含箱含左筐 / 去左筐 / 去箱）在任何时刻严格互斥，由单画布内存常驻位图绘制
  // The roll hands off to the right-hand still immediately, not to the left nest.
  const chestOwnsDragon = ui.chest.phase !== 'idle';
  const chestActive = chestOwnsDragon && noChestDecoded;
  const swapLeftBasket = !chestActive && !rollActive && (scrollReturnActive || (wantsSwap && seqReady)) && noLeftBasketDecoded;
  const baseSlotId = chestActive
    ? 'slot.scene.archive.base-no-chest'
    : swapLeftBasket
      ? 'slot.scene.archive.base-no-left-basket'
      : 'slot.scene.archive.base';

  const dragonFrameOverride = useMemo(() => {
    if (ui.dragon === 'closing_scroll') return { start: DRAGON_READ_OPEN_FRAME, stop: DRAGON_READ_CLOSED_FRAME };
    if (ui.dragon === 'returning_scroll') return { staticFrame: DRAGON_READ_CLOSED_FRAME };
    if (ui.dragon === 'settled' || ui.dragon === 'rolling_right' || ui.dragon === 'rolling_left') {
      return { staticFrame: DRAGON_WAKE_ALERT_FRAME };
    }
    return undefined;
  }, [ui.dragon]);

  const chestMarkerLabel = ui.isOpeningChest
    ? t('archive.chest.opening')
    : ui.chest.phase === 'closing'
      ? t('archive.chest.closing')
      : t('archive.tab.chest');

  return (
    <div className="absolute inset-0 overflow-hidden" data-scene="archive" data-archive-base={baseSlotId}>
      {!props.desktopOverlay && <BaseLayer slot={sceneSlot(baseSlotId)} fallbackUrl={chestActive ? "/assets/rooms/archive-no-chest.png" : "/assets/rooms/archive.png"} />}
      <SkylightStars />
      <LampGlow />
      {/* 宝箱叠层、床上翻滚或归卷透明 WebM 接管期间隐藏旧小肥龙层，绝不同屏出现两条龙 */}
      {!chestOwnsDragon && !scrollReturnActive && !hideLeftDragonForRoll && (
        <CharacterView
          state={pose.state}
          stepElapsedMs={0}
          animKey={`dragon:${pose.state}:${ui.dragon}`}
          zzz={pose.zzz}
          idleMotion={pose.state === 'dragon.doze' ? quietIdle : undefined}
          frameOverride={dragonFrameOverride}
          onInstruction={handleInstruction}
          onSequenceReady={setSeqReady}
          onSequenceComplete={ui.advanceDragon}
        />
      )}
      <DragonIdleFire side={quietIdle && chestActive && ui.chest.phase === 'closed_hold' ? 'right' :
        quietIdle && ui.dragon === 'idle' && pose.state === 'dragon.doze' && !chestOwnsDragon && !rollActive && !scrollReturnActive ? 'left' : null} />
      <DragonRollOverlay
        direction={rollDirection}
        token={ui.rollToken}
        onVisualReadyChange={setRollVisualReady}
        onComplete={ui.onRollComplete}
        onError={ui.onRollError}
      />
      <DragonScrollReturnOverlay
        active={scrollReturnWanted}
        token={ui.scrollReturnToken}
        baseReady={noLeftBasketDecoded}
        onVisualReadyChange={setScrollReturnVisualReady}
        onComplete={ui.onScrollReturnComplete}
        onError={ui.onScrollReturnError}
      />
      <DragonChestOverlay
        chest={ui.chest}
        baseReady={noChestDecoded}
        onOpenProgress={ui.onChestOpenProgress}
        onOpenEnded={ui.onChestOpenEnded}
        onCloseEnded={ui.onChestCloseEnded}
        onMediaError={ui.onChestMediaError}
      />
      {chestActive && ui.chest.phase === 'closed_hold' && (
        <ZzzMarker box={{ x: 1143, y: 457, w: 344, h: 160 }} zIndex={Z.bubbles} />
      )}
      <DustMotes />

      {!props.archiveOnly && <button
        type="button"
        className="hotspot group focus-ring flex items-end justify-center pb-8"
        style={{ ...boxStyle(HOTSPOTS.archiveReturn), zIndex: Z.hotspots }}
        onClick={() => cmd.requestScene('main')}
        aria-label={t('scene.archiveReturn')}
        title={t('scene.archiveReturn')}
      >
        <RoomPointMarker label={t('scene.archiveReturn')} icon="back" />
      </button>}

      {!props.hideHotspots && <>{!swapLeftBasket && (
        <button
          type="button"
          className="hotspot group focus-ring flex items-center justify-center"
          style={{ ...boxStyle(HOTSPOTS.leftBasket), zIndex: Z.hotspots }}
          aria-label={t('scene.leftBasket')}
          title={t('archive.roompoint.basket')}
          onClick={() => ui.openScrollBasket('all')}
        >
          <RoomPointMarker label={t('archive.tab.scrolls')} icon="scroll" />
        </button>
      )}

      <button
        type="button"
        className="hotspot group focus-ring flex items-center justify-center"
        style={{ ...boxStyle(HOTSPOTS.rightBasket), zIndex: Z.hotspots }}
        aria-label={t('scene.rightBasket')}
        title={t('scene.rightBasket')}
        onClick={() => ui.openScrollBasket('rejected')}
      >
        <span className="-translate-x-6">
          <RoomPointMarker label={t('verdict.rejected')} icon="flame" />
        </span>
      </button>

      <button
        type="button"
        className="hotspot group focus-ring flex items-center justify-center"
        style={{ ...boxStyle(HOTSPOTS.chest), zIndex: Z.hotspots }}
        aria-label={t('scene.chest')}
        title={t('archive.roompoint.chest')}
        data-hotspot="chest"
        onClick={ui.openChest}
      >
        <RoomPointMarker label={chestMarkerLabel} icon="chest" />
      </button>

      </>}
      {ui.hint && <HintBubble hint={ui.hint} />}
    </div>
  );
}
