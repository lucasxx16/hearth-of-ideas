import { useEffect, useRef, useState } from 'react';
import { ASSET_SOURCES } from '../assets/asset-sources';
import { DRAGON_NEST } from '../assets/layout';
import { ArchiveCatalog } from '../components/hud/ArchiveCatalog';
import { ProvenanceDrawer } from '../components/hud/ProvenanceDrawer';
import { ArchiveRoom } from '../components/scene/ArchiveRoom';
import { Stage } from '../components/scene/Stage';
import { UiProvider, useUi } from '../components/ui-state';
import { useEngineCommands, useEngineSnapshot } from '../react/engine-context';
import { useI18n } from '../i18n/I18nProvider';
import { plateURL } from './protocol';

type Entry = 'scrolls' | 'chest';
type Core = { invoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T> };
const core = () => (window as Window & { __TAURI__?: { core?: Core } }).__TAURI__?.core;
const control = 'focus-ring rounded border border-[#bd975f]/70 bg-[#312436] px-2 py-1 text-[#f3dfb7] hover:bg-[#48344c]';
export function ArchiveWallpaperV5() {
  const d = DRAGON_NEST, scale = 300 / d.cell.w;
  const { imageCell, expectedSize } = ASSET_SOURCES['src.dragon.sleep'];
  return <div className="pointer-events-none h-full w-full" data-v5-wallpaper aria-hidden="true">
    <Stage>
      <img className="absolute inset-0 h-full w-full" src={plateURL('slot.scene.archive.base')} alt="" draggable={false} />
      {imageCell && expectedSize && <div data-v5-nest-dragon className="absolute overflow-hidden" style={{left:d.anchor.x-d.foot.x*scale,top:d.anchor.y-d.foot.y*scale,width:d.cell.w*scale,height:d.cell.h*scale}}>
        <img className="absolute max-w-none" style={{left:-imageCell.x*scale,top:-imageCell.y*scale,width:expectedSize.w*scale,height:expectedSize.h*scale}}
          src="/assets/characters/dragon/sleep-v3.png" alt="" draggable={false} />
      </div>}
    </Stage>
  </div>;
}
function EntryIcon({ kind }: {kind: Entry}) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    {kind === 'chest' ? <path d="M3 10V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8Zm0 0h18m-11 0v4h4v-4" /> :
      <path d="M5 3h13a3 3 0 0 1 3 3v1H8V6a3 3 0 0 0-3-3Zm0 0a2.5 2.5 0 0 0-2.5 2.5V8H5m3-1v11a3 3 0 0 0 3 3h7a3 3 0 0 0 2-3h-8a2 2 0 0 1-2-2m1-5h5m-5 3h4" />}
  </svg>;
}
export function ArchiveDockV5() {
  const zh = document.documentElement.lang.startsWith('zh');
  return <div data-v5-dock className="grid h-full w-full grid-cols-2 gap-1 bg-[#201721] p-1 text-sm font-semibold">
    {(['scrolls','chest'] as const).map(kind => <button key={kind} type="button" data-entry={kind} className={control+' flex items-center justify-center gap-1.5 whitespace-nowrap'}
      onClick={() => { const b = core(); if (b) void b.invoke('show_panel',{entry:kind}); else window.location.search='?v5=panel-v5&entry='+kind; }}>
      <EntryIcon kind={kind}/>{kind==='chest' ? (zh?'宝箱':'Chest') : (zh?'卷轴':'Scrolls')}
    </button>)}
  </div>;
}
function PanelContents() {
  const ui = useUi(), cmd = useEngineCommands(), snap = useEngineSnapshot();
  const { lang } = useI18n();
  const zh=lang.startsWith('zh');
  const actionRef=useRef<(entry: Entry)=>void>(()=>{});
  actionRef.current=entry=> {
    if (ui.drawerEventId) ui.closeDrawer();
    if(entry==='chest') ui.openChest();
    else ui.openScrollBasket('all');
  };
  const [playWhenReady,setPlayWhenReady]=useState(false);
  useEffect(() => {
    const b=core();
    let alive=true, chain=Promise.resolve();
    const take=()=>{chain=chain.then(async()=>{
      if (!alive || !b) return;
      const entry=await b.invoke<Entry|null>('take_panel_entry');
      if (alive && entry) actionRef.current(entry);
    }).catch(console.error);};
    if(b){
      window.addEventListener('hearth:panel-entry',take);
      take();
    } else {
      const entry=new URLSearchParams(location.search).get('entry');
      // Schedule after StrictMode's setup/cleanup pass.
      if(entry==='chest'||entry==='scrolls') queueMicrotask(()=>{if(alive)actionRef.current(entry);});
    }
    return()=>{alive=false;window.removeEventListener('hearth:panel-entry',take);};
  },[]);
  useEffect(() => {
    if (!playWhenReady) return;
    if (snap.connection.mode === 'REPLAY') { setPlayWhenReady(false); cmd.playDataset(); }
    else if (!snap.connection.replayChecking && !snap.connection.replayAvailable) setPlayWhenReady(false);
  },[playWhenReady,snap.connection.mode,snap.connection.replayChecking,snap.connection.replayAvailable,cmd]);
  useEffect(() => {
    const escape = (e:KeyboardEvent) => {
      if (e.key === 'Escape' && !ui.drawerEventId) {
        if (ui.catalogOpen || ui.isOpeningChest) ui.closeCatalog();
        else void core()?.invoke('hide_panel');
      }
    };
    window.addEventListener('keydown',escape);
    return () => window.removeEventListener('keydown',escape);
  },[ui.drawerEventId,ui.catalogOpen,ui.isOpeningChest,ui.closeCatalog]);
  return <main data-v5-panel className="flex h-full flex-col overflow-hidden rounded-xl border border-[#b6915b] bg-[#241a29] text-[#f3dfb7]">
    <header className="flex shrink-0 items-center gap-2 border-b border-[#bd975f]/40 px-2 py-2 text-xs">
      <strong className="mr-auto truncate px-1">{zh?'树洞星光档案室':'Starlight Archive'}</strong>
      <button className={control} onClick={() => {
        ui.setCatalogOpen(true);
        if(snap.connection.mode==='REPLAY') cmd.playDataset();
        else {cmd.setConnectionMode('REPLAY');setPlayWhenReady(true);}
      }}>{zh?'历史回放':'Historical replay'} · REPLAY</button>
      {core() && <>
        <button className={control} onClick={() => void core()?.invoke('exit_desktop')}>{zh?'退出桌宠':'Quit'}</button>
        <button className={control} aria-label={zh?'收起':'Hide'} onClick={() => void core()?.invoke('hide_panel')}>×</button>
      </>}
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div data-v6-room className="aspect-[1672/941] w-full border-b border-[#bd975f]/45">
        <Stage><ArchiveRoom archiveOnly /></Stage>
      </div>
      <div className="p-2"><ArchiveCatalog wide /></div>
    </div>
    {ui.drawerEventId && <ProvenanceDrawer />}
  </main>;
}
export function ArchivePanelV5() {
  return <UiProvider><PanelContents /></UiProvider>;
}
