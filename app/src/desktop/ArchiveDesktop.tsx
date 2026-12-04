import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArchiveCatalog } from '../components/hud/ArchiveCatalog';
import { ProvenanceDrawer } from '../components/hud/ProvenanceDrawer';
import { ArchiveRoom } from '../components/scene/ArchiveRoom';
import { Stage } from '../components/scene/Stage';
import { UiProvider, useUi } from '../components/ui-state';
import { useEngineCommands, useEngineSnapshot } from '../react/engine-context';
import { collectHotspots, plateURL, type Plate } from './protocol';

type Native = { core: { invoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T> } };
const bridge = () => (window as Window & { __TAURI__?: Native }).__TAURI__?.core;
export const desktopRole = (window as Window & { __HEARTH_LAYER__?: string }).__HEARTH_LAYER__;

export function ArchiveWallpaper() {
  const [plate, setPlate] = useState<Plate>('slot.scene.archive.base');
  useEffect(() => {
    const onPlate = (event: Event) => setPlate((event as CustomEvent<Plate>).detail);
    window.addEventListener('hearth:plate', onPlate);
    void bridge()?.invoke<Plate>('current_plate').then(setPlate).catch(() => {});
    return () => window.removeEventListener('hearth:plate', onPlate);
  }, []);
  return <Stage><img className="absolute inset-0 h-full w-full" src={plateURL(plate)} alt="" draggable={false} /></Stage>;
}

function Pet(props: { native: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const ui = useUi();
  const cmd = useEngineCommands();
  const openChest = useRef(ui.openChest);
  openChest.current = ui.openChest;
  useEffect(() => {
    if (!props.native) return;
    const trigger = () => openChest.current();
    window.addEventListener('hearth:native-chest', trigger);
    return () => window.removeEventListener('hearth:native-chest', trigger);
  }, [props.native]);
  const snap = useEngineSnapshot();
  const [modeRequested, setModeRequested] = useState(false);
  useLayoutEffect(() => {
    if (!props.native || !host.current) return;
    const el = host.current;
    const core = bridge();
    if (!core) return;
    let last = '';
    let lastPlate = '';
    const send = () => {
      const rects = collectHotspots(el, undefined, true);
      const chest = collectHotspots(el, 'button[data-hotspot=chest]:not(:disabled)')[0] ?? null;
      const signature = JSON.stringify([devicePixelRatio, rects, chest]);
      if (signature !== last) {
        last = signature;
        void core.invoke('update_hotspots', { rects, dpr: devicePixelRatio, chest }).catch(() => { last = ''; });
      }
      const plate = el.querySelector('[data-archive-base]')?.getAttribute('data-archive-base');
      if (plate && plate !== lastPlate) {
        lastPlate = plate;
        void core.invoke('update_plate', { plate }).catch(() => { lastPlate = ''; });
      }
    };
    const tick = window.setInterval(send, 75);
    send();
    return () => {
      window.clearInterval(tick);
      void core.invoke('update_hotspots', { rects: [], dpr: 1, chest: null }).catch(() => {});
    };
  }, [props.native]);
  useEffect(() => {
    if (modeRequested && snap.connection.mode === 'REPLAY') {
      setModeRequested(false);
      cmd.playDataset();
    }
  }, [modeRequested, snap.connection.mode, cmd]);
  return (
    <div className="relative h-full w-full" ref={host} data-archive-desktop={props.native ? 'pet' : 'preview'}>
      <Stage transparent={props.native}>
        <ArchiveRoom desktopOverlay={props.native} archiveOnly />
      </Stage>
      <div className="pointer-events-none absolute inset-0 flex max-h-full flex-col items-start gap-2 overflow-hidden p-3" style={{ zIndex: 80 }}>
        <div className="pointer-events-none flex gap-2">
          <button type="button" className="pointer-events-auto rounded bg-[#211827] px-3 py-2 text-[#f3e4c4]" onClick={() => {
            if (snap.connection.mode === 'REPLAY') cmd.playDataset();
            else { setModeRequested(true); cmd.setConnectionMode('REPLAY'); }
          }}>历史回放 · REPLAY</button>
          {props.native && <button type="button" className="pointer-events-auto rounded bg-[#211827] px-3 py-2 text-[#f3e4c4]"
            onClick={() => { void bridge()?.invoke('exit_desktop'); }}>退出桌宠</button>}
        </div>
        <ArchiveCatalog />
        {ui.drawerEventId && <ProvenanceDrawer />}
      </div>
    </div>
  );
}

export function ArchiveDesktop(props: { native: boolean }) {
  return <UiProvider><Pet {...props} /></UiProvider>;
}
