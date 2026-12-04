import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CHEST_INITIAL,
  notifyChestCloseEnded,
  notifyChestMediaError,
  notifyChestOpenEnded,
  notifyChestOpenProgress,
  releaseChestToScroll,
  requestCloseChest,
  requestOpenChest,
  resetChestCycle,
  settleChestSleeping,
  type ChestCycleState,
} from '../engine/characters/chest-cycle';
import type { ArchiveInteraction } from '../engine/characters/dragon';
import type { DataSource, Verdict } from '../engine/types';
import type { RollDirection } from './scene/DragonRollOverlay';

// 只存在于 UI 层的状态：面板显隐、抽屉目标、档案目录筛选、连接面板与小恶魔面板、档案室龙的交互阶段与雕花宝箱开关状态。
// 这些状态都不随语言切换重置，也不进入引擎（design：HUD 组件）。

export interface CatalogFilter {
  verdict: Verdict | 'all';
  source: DataSource | 'all';
}

export interface Hint {
  id: number;
  textKey: string;
  x: number;
  y: number;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

interface UiValue {
  showPomodoro: boolean;
  togglePomodoro(): void;
  showLog: boolean;
  toggleLog(): void;
  drawerEventId: string | null;
  openDrawer(eventId: string, origin?: 'scroll' | 'chest' | 'log' | 'scene'): void;
  closeDrawer(): void;
  catalogOpen: boolean;
  setCatalogOpen(open: boolean): void;
  closeCatalog(): void;
  catalogFilter: CatalogFilter;
  setCatalogFilter(f: CatalogFilter): void;
  connPanelOpen: boolean;
  setConnPanelOpen(open: boolean): void;
  impPanelOpen: boolean;
  setImpPanelOpen(open: boolean): void;
  dragon: ArchiveInteraction;
  advanceDragon(): void;
  scrollReturnToken: number;
  onScrollReturnComplete(token: number): void;
  onScrollReturnError(token: number): void;
  rollToken: number;
  isOpeningChest: boolean;
  onRollComplete(token: number, direction: RollDirection): void;
  onRollError(token: number, direction: RollDirection): void;
  chest: ChestCycleState;
  openChest(): void;
  closeChest(): void;
  openScrollBasket(verdict?: Verdict | 'all'): void;
  onChestOpenProgress(token: number, currentTimeSec: number): void;
  onChestOpenEnded(token: number): void;
  onChestCloseEnded(token: number): void;
  onChestMediaError(token: number): void;
  hint: Hint | null;
  showHint(textKey: string, x: number, y: number): void;
  resetArchiveUi(): void;
}

type RollRightTarget = 'open_chest' | 'sleep' | 'scrolls';
type RollLeftTarget = 'idle' | 'pull';

const UiContext = createContext<UiValue | null>(null);

export function UiProvider(props: { children: ReactNode }) {
  const [showPomodoro, setShowPomodoro] = useState(true);
  const [showLog, setShowLog] = useState(false);
  const [drawerEventId, setDrawerEventId] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>({ verdict: 'all', source: 'all' });
  const [connPanelOpen, setConnPanelOpen] = useState(false);
  const [impPanelOpen, setImpPanelOpen] = useState(false);
  const [dragon, setDragon] = useState<ArchiveInteraction>('idle');
  const [scrollReturnToken, setScrollReturnToken] = useState(0);
  const [rollToken, setRollToken] = useState(0);
  const [rollRightTarget, setRollRightTarget] = useState<RollRightTarget>('open_chest');
  const [chest, setChest] = useState<ChestCycleState>(CHEST_INITIAL);
  const [hint, setHint] = useState<Hint | null>(null);
  const timers = useRef<number[]>([]);
  const hintSeq = useRef(0);
  const drawerOpenRef = useRef(false);
  const chestRef = useRef<ChestCycleState>(CHEST_INITIAL);
  const dragonRef = useRef<ArchiveInteraction>('idle');
  const scrollReturnTokenRef = useRef(0);
  const rollTokenRef = useRef(0);
  const rollRightTargetRef = useRef<RollRightTarget>('open_chest');
  const rollLeftTargetRef = useRef<RollLeftTarget>('idle');
  const rollLeftAfterChestCloseRef = useRef(false);

  const commitRollRightTarget = useCallback((next: RollRightTarget) => {
    rollRightTargetRef.current = next;
    setRollRightTarget(next);
  }, []);

  const commitDragon = useCallback((next: ArchiveInteraction | ((prev: ArchiveInteraction) => ArchiveInteraction)) => {
    // Mailbox commands can share a React batch: subsequent commands must see the new phase immediately.
    const resolved = typeof next === 'function' ? next(dragonRef.current) : next;
    dragonRef.current = resolved;
    setDragon(resolved);
  }, []);

  const bumpScrollReturnToken = useCallback(() => {
    scrollReturnTokenRef.current += 1;
    setScrollReturnToken(scrollReturnTokenRef.current);
    return scrollReturnTokenRef.current;
  }, []);

  const bumpRollToken = useCallback(() => {
    rollTokenRef.current += 1;
    setRollToken(rollTokenRef.current);
    return rollTokenRef.current;
  }, []);

  const commitChest = useCallback((next: ChestCycleState) => {
    chestRef.current = next;
    setChest(next);
  }, []);

  const clearDragonTimers = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  }, []);

  /** 在右侧箱窝直接触发开箱（小肥龙已在右侧或刚滚到右侧）。 */
  const beginChestOpenNow = useCallback(() => {
    const res = requestOpenChest(chestRef.current, { reducedMotion: prefersReducedMotion() });
    if (res.changed) {
      bumpScrollReturnToken();
      clearDragonTimers();
      commitDragon('settled');
      setDrawerEventId(null);
      drawerOpenRef.current = false;
      commitChest(res.state);
      if (res.openUiNow) {
        setCatalogFilter({ verdict: 'accepted', source: 'all' });
        setCatalogOpen(true);
      } else {
        setCatalogOpen(false);
      }
      return;
    }
    if (res.openUiNow) {
      setCatalogFilter({ verdict: 'accepted', source: 'all' });
      setCatalogOpen(true);
    }
  }, [bumpScrollReturnToken, clearDragonTimers, commitChest, commitDragon]);

  const startRollLeft = useCallback(
    (target: RollLeftTarget) => {
      rollLeftAfterChestCloseRef.current = false;
      rollLeftTargetRef.current = target;
      if (chestRef.current.phase !== 'idle') {
        commitChest(releaseChestToScroll(chestRef.current));
      }
      if (prefersReducedMotion()) {
        commitDragon(target === 'pull' && drawerOpenRef.current ? 'pulling' : 'idle');
        return;
      }
      bumpScrollReturnToken();
      bumpRollToken();
      clearDragonTimers();
      commitDragon('rolling_left');
    },
    [bumpRollToken, bumpScrollReturnToken, clearDragonTimers, commitChest, commitDragon],
  );

  const openDrawer = useCallback(
    (eventId: string, origin: 'scroll' | 'chest' | 'log' | 'scene' = 'scene') => {
      // 数据展示从不等待龙的动画：抽屉立即打开（Requirement 14.1）
      setDrawerEventId(eventId);
      drawerOpenRef.current = true;
      if (origin === 'scroll') {
        const chestPhase = chestRef.current.phase;
        if (dragonRef.current === 'rolling_right' && rollRightTargetRef.current === 'scrolls') return;
        if (dragonRef.current === 'rolling_left') {
          rollLeftTargetRef.current = 'pull';
          return;
        }
        if (chestPhase === 'closed_hold') {
          // 小肥龙在右侧箱窝：先向左滚回左筐，再抽卷轴，杜绝瞬移
          startRollLeft('pull');
          return;
        }
        if ((chestPhase === 'open_hold' || chestPhase === 'closing') && !prefersReducedMotion()) {
          // 宝箱还开着：先合盖再滚回左筐抽卷轴
          rollLeftAfterChestCloseRef.current = true;
          rollLeftTargetRef.current = 'pull';
          const next = requestCloseChest(chestRef.current, { reducedMotion: false });
          if (next !== chestRef.current) commitChest(next);
          return;
        }
        if (chestPhase !== 'idle') {
          commitChest(releaseChestToScroll(chestRef.current));
        }
        bumpRollToken();
        bumpScrollReturnToken();
        clearDragonTimers();
        commitDragon(dragonRef.current === 'idle' && !prefersReducedMotion() ? 'waking_for_scroll' : 'pulling');
      }
    },
    [bumpRollToken, bumpScrollReturnToken, clearDragonTimers, commitChest, commitDragon, startRollLeft],
  );

  /** 由 FrameSequencePlayer 播完当前段时驱动：pull -> read(0→64) -> holding -> closing_scroll(64→140) -> returning_scroll(return.webm) -> settled(46)。 */
  const advanceDragon = useCallback(() => {
    commitDragon((prev) => {
      if (prev === 'waking_for_scroll') return drawerOpenRef.current ? 'pulling' : 'idle';
      if (prev === 'pulling') {
        if (drawerOpenRef.current) return 'reading';
        if (prefersReducedMotion()) return 'settled';
        bumpScrollReturnToken();
        return 'returning_scroll';
      }
      if (prev === 'reading') {
        if (drawerOpenRef.current) return 'holding';
        if (prefersReducedMotion()) return 'settled';
        return 'closing_scroll';
      }
      if (prev === 'closing_scroll') {
        if (prefersReducedMotion()) return 'settled';
        bumpScrollReturnToken();
        return 'returning_scroll';
      }
      return prev;
    });
  }, [bumpScrollReturnToken, commitDragon]);

  useEffect(() => {
    if (dragon !== 'waking_for_scroll') return;
    const id = window.setTimeout(() => {
      if (dragonRef.current === 'waking_for_scroll') advanceDragon();
    }, 3500);
    return () => window.clearTimeout(id);
  }, [dragon, advanceDragon]);

  const scheduleRollBackToSleep = useCallback(() => {
    clearDragonTimers();
    if (prefersReducedMotion()) {
      commitDragon('settled');
      commitChest(settleChestSleeping(chestRef.current));
      return;
    }
    // 归筐空爪收回后先停半拍（400ms），再原路滚回右床入睡
    commitDragon('settled');
    timers.current.push(
      window.setTimeout(() => {
        if (dragonRef.current !== 'settled' || chestRef.current.phase !== 'idle' || drawerOpenRef.current) return;
        commitRollRightTarget('sleep');
        bumpRollToken();
        commitDragon('rolling_right');
      }, 400),
    );
  }, [bumpRollToken, clearDragonTimers, commitChest, commitDragon, commitRollRightTarget]);

  const onScrollReturnComplete = useCallback(
    (token: number) => {
      if (token !== scrollReturnTokenRef.current) return;
      if (dragonRef.current !== 'returning_scroll') return;
      scheduleRollBackToSleep();
    },
    [scheduleRollBackToSleep],
  );

  const onScrollReturnError = useCallback(
    (token: number) => {
      if (token !== scrollReturnTokenRef.current) return;
      if (dragonRef.current !== 'returning_scroll') return;
      scheduleRollBackToSleep();
    },
    [scheduleRollBackToSleep],
  );

  const finishRoll = useCallback(
    (token: number, direction: RollDirection) => {
      if (token !== rollTokenRef.current) return;
      if (direction === 'right' && dragonRef.current === 'rolling_right') {
        if (rollRightTargetRef.current === 'sleep') {
          commitDragon('settled');
          commitChest(settleChestSleeping(chestRef.current));
        } else if (rollRightTargetRef.current === 'scrolls') {
          startRollLeft(drawerOpenRef.current ? 'pull' : 'idle');
        } else {
          beginChestOpenNow();
        }
        return;
      }
      if (direction === 'left' && dragonRef.current === 'rolling_left') {
        const target = rollLeftTargetRef.current;
        rollLeftTargetRef.current = 'idle';
        commitDragon(target === 'pull' && drawerOpenRef.current ? 'pulling' : 'idle');
      }
    },
    [beginChestOpenNow, commitChest, commitDragon, startRollLeft],
  );

  const onRollComplete = finishRoll;
  const onRollError = finishRoll;

  /** 退出单份记录详情只关闭抽屉，绝不触发关箱；若小肥龙正捧着卷轴，则合卷 → 放回左筐 → 停半拍 → 滚回右床入睡。 */
  const closeDrawer = useCallback(() => {
    const wasOpen = drawerOpenRef.current;
    setDrawerEventId(null);
    drawerOpenRef.current = false;
    if (!wasOpen) return;
    clearDragonTimers();
    if (dragonRef.current === 'waking_for_scroll') {
      commitDragon('idle');
    } else if (dragonRef.current === 'holding') {
      if (prefersReducedMotion()) {
        commitDragon('settled');
        commitChest(settleChestSleeping(chestRef.current));
      } else {
        commitDragon('closing_scroll');
      }
    }
  }, [clearDragonTimers, commitChest, commitDragon]);

  const openChest = useCallback(() => {
    rollLeftAfterChestCloseRef.current = false;
    // 若正在滚回右床入睡，顺势升级为到位后直接开箱，不打断当前翻滚
    if (dragonRef.current === 'rolling_right') {
      if (rollRightTargetRef.current !== 'open_chest') {
        commitRollRightTarget('open_chest');
        setCatalogOpen(false);
      }
      return;
    }
    const chestPhase = chestRef.current.phase;
    if (chestPhase === 'opening' || chestPhase === 'closing') return;
    if (chestPhase === 'open_hold') {
      setCatalogFilter({ verdict: 'accepted', source: 'all' });
      setCatalogOpen(true);
      return;
    }
    // 已经在右侧箱窝（closed_hold）或减少动态效果：直接开箱
    if (chestPhase === 'closed_hold' || prefersReducedMotion()) {
      beginChestOpenNow();
      return;
    }
    // 当前在左侧卷轴窝：先在紫毯上向右翻滚到右箱窝，滚到位后自动接开箱动画，杜绝瞬移
    commitRollRightTarget('open_chest');
    bumpScrollReturnToken();
    bumpRollToken();
    clearDragonTimers();
    setDrawerEventId(null);
    drawerOpenRef.current = false;
    setCatalogOpen(false);
    commitDragon('rolling_right');
  }, [beginChestOpenNow, bumpRollToken, bumpScrollReturnToken, clearDragonTimers, commitDragon, commitRollRightTarget]);

  const closeChest = useCallback(() => {
    rollLeftAfterChestCloseRef.current = false;
    if (dragonRef.current === 'rolling_right') {
      bumpRollToken();
      commitDragon('settled');
    }
    const next = requestCloseChest(chestRef.current, { reducedMotion: prefersReducedMotion() });
    if (next !== chestRef.current) {
      commitChest(next);
    }
  }, [bumpRollToken, commitChest, commitDragon]);

  const closeCatalog = useCallback(() => {
    setCatalogOpen(false);
    rollLeftAfterChestCloseRef.current = false;
    if (dragonRef.current === 'rolling_right' && rollRightTargetRef.current === 'open_chest') {
      bumpRollToken();
      commitDragon('settled');
    }
    const phase = chestRef.current.phase;
    if (phase === 'open_hold' || phase === 'opening') {
      setDrawerEventId(null);
      drawerOpenRef.current = false;
      const next = requestCloseChest(chestRef.current, { reducedMotion: prefersReducedMotion() });
      if (next !== chestRef.current) commitChest(next);
    }
  }, [bumpRollToken, commitChest, commitDragon]);

  const openScrollBasket = useCallback(
    (verdict: Verdict | 'all' = 'all') => {
      setCatalogFilter({ verdict, source: 'all' });
      setCatalogOpen(true);
      if (dragonRef.current === 'rolling_right') {
        // The right roll must hand the dragon back, not leave the awake still stranded.
        commitRollRightTarget('scrolls');
        return;
      }
      const phase = chestRef.current.phase;
      if (phase === 'open_hold' || phase === 'closing') {
        if (prefersReducedMotion()) {
          startRollLeft('idle');
        } else {
          rollLeftAfterChestCloseRef.current = true;
          rollLeftTargetRef.current = 'idle';
          const next = requestCloseChest(chestRef.current, { reducedMotion: false });
          if (next !== chestRef.current) commitChest(next);
        }
      } else if (phase === 'opening' || phase === 'closed_hold') {
        // Abandon the open clip with a token bump so stale progress cannot steal the scroll UI.
        startRollLeft('idle');
      } else if (dragonRef.current === 'settled' && !drawerOpenRef.current) {
        clearDragonTimers();
        commitDragon('idle');
      }
    },
    [clearDragonTimers, commitChest, commitDragon, commitRollRightTarget, startRollLeft],
  );

  const onChestOpenProgress = useCallback(
    (token: number, currentTimeSec: number) => {
      const res = notifyChestOpenProgress(chestRef.current, token, currentTimeSec);
      if (res.shouldOpenUi) {
        commitChest(res.state);
        setCatalogFilter({ verdict: 'accepted', source: 'all' });
        setCatalogOpen(true);
      }
    },
    [commitChest],
  );

  const onChestOpenEnded = useCallback(
    (token: number) => {
      const res = notifyChestOpenEnded(chestRef.current, token);
      if (res.state !== chestRef.current) {
        commitChest(res.state);
      }
      if (res.shouldOpenUi) {
        setCatalogFilter({ verdict: 'accepted', source: 'all' });
        setCatalogOpen(true);
      }
    },
    [commitChest],
  );

  const onChestCloseEnded = useCallback(
    (token: number) => {
      const next = notifyChestCloseEnded(chestRef.current, token);
      if (next !== chestRef.current) {
        commitChest(next);
        if (rollLeftAfterChestCloseRef.current) {
          startRollLeft(rollLeftTargetRef.current);
        }
      }
    },
    [commitChest, startRollLeft],
  );

  const onChestMediaError = useCallback(
    (token: number) => {
      const res = notifyChestMediaError(chestRef.current, token);
      if (res.state !== chestRef.current) {
        const wasClosing = chestRef.current.phase === 'closing';
        commitChest(res.state);
        if (wasClosing && rollLeftAfterChestCloseRef.current) {
          startRollLeft(rollLeftTargetRef.current);
        } else if (res.state.phase === 'idle' && dragonRef.current === 'settled') {
          commitDragon('idle');
        }
      }
      if (res.openUiNow) {
        setCatalogFilter({ verdict: 'accepted', source: 'all' });
        setCatalogOpen(true);
      }
    },
    [commitChest, commitDragon, startRollLeft],
  );

  const showHint = useCallback((textKey: string, x: number, y: number) => {
    hintSeq.current += 1;
    const id = hintSeq.current;
    setHint({ id, textKey, x, y });
    window.setTimeout(() => setHint((h) => (h && h.id === id ? null : h)), 2600);
  }, []);

  const resetArchiveUi = useCallback(() => {
    rollLeftAfterChestCloseRef.current = false;
    rollLeftTargetRef.current = 'idle';
    bumpRollToken();
    bumpScrollReturnToken();
    clearDragonTimers();
    commitDragon('idle');
    setDrawerEventId(null);
    drawerOpenRef.current = false;
    commitChest(resetChestCycle(chestRef.current));
    setCatalogOpen(true);
    setCatalogFilter({ verdict: 'all', source: 'all' });
  }, [bumpRollToken, bumpScrollReturnToken, clearDragonTimers, commitChest, commitDragon]);

  const isOpeningChest = chest.phase === 'opening' || (dragon === 'rolling_right' && rollRightTarget === 'open_chest');

  const value = useMemo<UiValue>(
    () => ({
      showPomodoro,
      togglePomodoro: () => setShowPomodoro((v) => !v),
      showLog,
      toggleLog: () => setShowLog((v) => !v),
      drawerEventId,
      openDrawer,
      closeDrawer,
      catalogOpen,
      setCatalogOpen,
      closeCatalog,
      catalogFilter,
      setCatalogFilter,
      connPanelOpen,
      setConnPanelOpen,
      impPanelOpen,
      setImpPanelOpen,
      dragon,
      advanceDragon,
      scrollReturnToken,
      onScrollReturnComplete,
      onScrollReturnError,
      rollToken,
      isOpeningChest,
      onRollComplete,
      onRollError,
      chest,
      openChest,
      closeChest,
      openScrollBasket,
      onChestOpenProgress,
      onChestOpenEnded,
      onChestCloseEnded,
      onChestMediaError,
      hint,
      showHint,
      resetArchiveUi,
    }),
    [
      showPomodoro,
      showLog,
      drawerEventId,
      openDrawer,
      closeDrawer,
      catalogOpen,
      closeCatalog,
      catalogFilter,
      connPanelOpen,
      impPanelOpen,
      dragon,
      advanceDragon,
      scrollReturnToken,
      onScrollReturnComplete,
      onScrollReturnError,
      rollToken,
      isOpeningChest,
      onRollComplete,
      onRollError,
      chest,
      openChest,
      closeChest,
      openScrollBasket,
      onChestOpenProgress,
      onChestOpenEnded,
      onChestCloseEnded,
      onChestMediaError,
      hint,
      showHint,
      resetArchiveUi,
    ],
  );
  return <UiContext.Provider value={value}>{props.children}</UiContext.Provider>;
}

export function useUi(): UiValue {
  const v = useContext(UiContext);
  if (!v) throw new Error('UiProvider missing');
  return v;
}
