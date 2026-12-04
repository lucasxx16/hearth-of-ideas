import { useEffect } from 'react';
import { ArchiveCatalog } from './components/hud/ArchiveCatalog';
import { ConnectionPanel } from './components/hud/ConnectionPanel';
import { Dock } from './components/hud/Dock';
import { EventLogPanel } from './components/hud/EventLogPanel';
import { ImpInfoPanel } from './components/hud/ImpInfoPanel';
import { PomodoroHUD } from './components/hud/PomodoroHUD';
import { ProvenanceDrawer } from './components/hud/ProvenanceDrawer';
import { TopBar } from './components/hud/TopBar';
import { ArchiveRoom } from './components/scene/ArchiveRoom';
import { CalibrationOverlay } from './components/scene/CalibrationOverlay';
import { MainView } from './components/scene/MainView';
import { SceneRoot, Stage } from './components/scene/Stage';
import { UiProvider, useUi } from './components/ui-state';
import { useEngineCommands, useEngineSnapshot } from './react/engine-context';

export interface AppProps {
  calibrate: boolean;
  showReference: boolean;
}

/** 一间可探索的小屋：只有场景、HUD 与 Dock 入口，没有任何自由文本输入框（Requirement 1.2）。 */
export function App(props: AppProps) {
  return (
    <UiProvider>
      <Shell {...props} />
    </UiProvider>
  );
}

function Shell(props: AppProps) {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const ui = useUi();
  const target = snap.scene.transition?.to ?? snap.scene.scene;
  const enteringArchive = target === 'archive';
  const inArchive = snap.scene.scene === 'archive' && !snap.scene.transition;
  const { resetArchiveUi, setConnPanelOpen, setImpPanelOpen } = ui;

  useEffect(() => {
    // 每次进入档案室：目录自动打开且筛选为"全部"（Requirement 15.1、15.2）；离开时同样中止进行中的宝箱动画
    if (enteringArchive) {
      resetArchiveUi();
      return () => {
        resetArchiveUi();
      };
    }
    return undefined;
  }, [enteringArchive, resetArchiveUi]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // ProvenanceDrawer 打开时交由它自身处理 Esc 并归还焦点
      if (ui.drawerEventId) return;
      if (ui.connPanelOpen) {
        setConnPanelOpen(false);
        return;
      }
      if (ui.impPanelOpen) {
        setImpPanelOpen(false);
        return;
      }
      if (snap.scene.scene === 'archive' && !snap.scene.transition) {
        cmd.requestScene('main');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    ui.drawerEventId,
    ui.connPanelOpen,
    ui.impPanelOpen,
    setConnPanelOpen,
    setImpPanelOpen,
    snap.scene.scene,
    snap.scene.transition,
    cmd,
  ]);

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <Stage>
          <SceneRoot render={(id) => (id === 'main' ? <MainView /> : <ArchiveRoom />)} />
          {props.calibrate && <CalibrationOverlay scene={snap.scene.scene} showReference={props.showReference} />}
        </Stage>
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-wrap items-start justify-between gap-3 overflow-hidden p-3">
          <div className="flex max-h-full min-h-0 max-w-full flex-col items-start gap-3">
            {ui.showLog && <EventLogPanel />}
            {inArchive && <ArchiveCatalog />}
            {inArchive && ui.drawerEventId && <ProvenanceDrawer />}
            <ConnectionPanel />
            <ImpInfoPanel />
          </div>
          <div className="ml-auto flex max-h-full min-h-0 max-w-full flex-wrap items-start justify-end gap-3">
            {!inArchive && ui.drawerEventId && <ProvenanceDrawer />}
            {ui.showPomodoro && <PomodoroHUD />}
          </div>
        </div>
      </main>
      <Dock />
    </div>
  );
}
