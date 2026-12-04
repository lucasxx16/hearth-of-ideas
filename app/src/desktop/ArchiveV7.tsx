import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {HearthPurpose,useHearthPurpose} from './HearthPurpose';
import { HearthDesktopMain, type DesktopReturn } from './HearthDesktopMain';
import { ArchiveFolio } from './ArchiveFolio';
import { WaymarkFace, waymarks, waymarkText, type Waymark } from './RoomWaymarks';
import { ArchiveSettings } from './ArchiveSettings';
import { ProvenanceDrawer } from '../components/hud/ProvenanceDrawer';
import { ArchiveRoom, RoomPointMarker } from '../components/scene/ArchiveRoom';
import { DesktopRun } from './DesktopRun';
import { RooftopRun } from '../components/rooftop/RooftopRun';
import { HearthExterior } from './HearthExterior';
import {H3RoomMotion,type H3Cue,type H3Prop} from './HearthH3Motion';
import {useCallback} from 'react';
import { ArchiveSessions } from './ArchiveSessions';
import { FishAttention,ATTENTION_MARK,ATTENTION_READY_MS,ATTENTION_INTRO_MS,ATTENTION_RECOVERY_MS,preloadFishAttention } from './FishAttention';
import { FishConnections,fishRouteLabel } from './FishConnections';
import { FISH_APPS,FISH_LABEL,bindFish,fishLayout,loadFishBindings,launchableFish,type FishApp,type FishTile } from './fish-connections';
import { useFishConnections } from './useFishConnections';
import { CharacterCard,type HearthCharacter } from './HearthCharacters';
import './HearthRoomObjects.css';
import './HearthActionHook.css';
import {GrokAnchorNotice,grokNoticeLabel} from './GrokNotice';
import {useGrokNotice} from './backend-client';
import type {AppConnection} from './ConnectApps';
import { launchHearthAction, rememberActionCues, seenActions, useHearthActions } from './hearth-actions';
import { RETURN_MS } from '../engine/characters/scripts';
import { HearthDaybook, type HearthResult } from './HearthDaybook';
import { isFocusResult, localDay } from '../engine/focus-daybook';
import { artifactKey } from '../engine/archive/archive-query';
import type { PyTorchReport } from '../engine/pytorch-report';
import type { ArchiveRecord } from '../engine/types';
import { DesktopFocus, FocusClock, type FocusView } from './DesktopFocus';
import type { LiveState } from '../engine/types';
import { Stage } from '../components/scene/Stage';
import { UiProvider, useUi } from '../components/ui-state';
import { useEngineCommands, useEngineSnapshot, useNow } from '../react/engine-context';
import { useI18n } from '../i18n/I18nProvider';
import './ArchiveDesk.css';

type FishEntry = `fish-${FishApp}`;
const fishEntry=(app:FishApp):FishEntry=>`fish-${app}`;
const entryFish=(entry:string)=>FISH_APPS.find(app=>entry===fishEntry(app));
type Entry = FishEntry|'scrolls'|'rejected'|'chest'|'menu'|'focus'|'daybook'|'actions'|'action-alert'|'sessions'|'window'|'window-back'|'archive'|'hall'|'run'|'takeover'|'release'|'recall'|'abort'|HearthCharacter;
const characterEntry=(x:Entry):x is HearthCharacter=>['fox','penguin','claude','grok'].includes(x);
type DesktopScene='main'|'archive'|'run'|'exterior';
type Area={id:Entry;x:number;y:number;w:number;h:number};
type Core = { invoke<T = void>(name:string,args?:Record<string,unknown>): Promise<T> };
const core = () => (window as Window & { __TAURI__?:{core?:Core} }).__TAURI__?.core;
const tell = (name:string,args?:Record<string,unknown>)=>core()?.invoke(name,args).catch(console.error);

function useMailbox<T>(event:string,command:string,onValue:(value:T)=>void) {
 const ref=useRef(onValue); ref.current=onValue;
 useEffect(()=>{
  const b=core(); if(!b)return;
  let alive=true, chain=Promise.resolve();
  const receive=()=>{chain=chain.then(async()=>{
   if(!alive)return;
   const got=await b.invoke<T|null>(command);
   if(alive&&got)ref.current(got);
  }).catch(console.error);};
  window.addEventListener(event,receive); receive();
  return()=>{alive=false;window.removeEventListener(event,receive);};
 },[event,command]);
}

type SourceStatus = { mode: 'LIVE'|'REPLAY'|'TEST'|null; status: LiveState['status']; };
const SOURCE_CHANNEL = 'hearth22-desktop-source';
function useSourceChannel(onMessage: (event: MessageEvent) => void) {
 const fn=useRef(onMessage);fn.current=onMessage;
 const ref=useRef<BroadcastChannel|null>(null);
 useEffect(()=>{
  const c=new BroadcastChannel(SOURCE_CHANNEL);ref.current=c;
  c.onmessage=(e)=>fn.current(e);
  return()=>{ref.current=null;c.close();};
 },[]);
 return ref;
}
function WallpaperDriver(){
 const ui=useUi(),cmd=useEngineCommands(),snap=useEngineSnapshot();
 const {lang}=useI18n(),zh=lang.startsWith('zh');
 const [replayRequested,setReplayRequested]=useState(false);
 const attentionReady=useRef(false);
 const lastImpCue=useRef<string|null>(null);
 useEffect(()=>{
  const b=core();
  if(!b)return;
  let active=true, timer=0;
  const known=new Set<string>();
  const poll=async()=>{
   try{
    const reports=await b.invoke<PyTorchReport[]>('read_pytorch_reports',{known:[...known].slice(-256)});
    if(active&&Array.isArray(reports))for(const report of reports){
     if(known.has(report.event_id))continue;
     cmd.ingestPyTorchReport(report);
     known.add(report.event_id);
     if(known.size>256){const first=known.values().next().value;if(first)known.delete(first);}
    }
   }catch{/* A locked or absent local inbox is nonfatal; try again. */}
   finally{if(active)timer=window.setTimeout(poll,2500);}
  };
  void poll();
  return()=>{active=false;window.clearTimeout(timer);};
 },[cmd]);
 useEffect(()=>{
  const active=snap.current;
  if(!core()||!active||active.record.event.type!=='compliance.warning'||lastImpCue.current===active.eventId)return;
  lastImpCue.current=active.eventId;void tell('imp_scene_attention');
 },[snap.current]);
 const focus:FocusView={timer:snap.pomodoro,quiet:snap.focusQuiet,buffered:snap.pending.length};
 const source:SourceStatus={mode:snap.connection.mode,status:snap.connection.live.status};
 const sourceChannel=useSourceChannel(e=>{
  const action=e.data?.action;
  if(action==='status')sourceChannel.current?.postMessage({...source,attentionReady:attentionReady.current,fishTiles});
  else if(action==='focus-status')sourceChannel.current?.postMessage({focus});
  else if(action==='focus-mode'){
   const mode=e.data?.mode;
   if(mode==='idle'||mode==='focus'||mode==='short_break'||mode==='long_break'){
    if(mode!==snap.pomodoro.mode)cmd.setPomodoroMode(mode);
   }
  }
  else if(action==='focus-quiet'&&typeof e.data?.quiet==='boolean')cmd.setFocusQuiet(e.data.quiet);
  else if(action==='connect'){setReplayRequested(false);cmd.reconnectLive();}
  else if(action==='disconnect'){setReplayRequested(false);cmd.setConnectionMode(null);}
  else if(action==='replay'){cmd.setConnectionMode('REPLAY');setReplayRequested(true);}
 });
 useEffect(()=>{sourceChannel.current?.postMessage(source);},[source.mode,source.status]);
 useEffect(()=>{
  if(!replayRequested)return;
  if(snap.connection.mode==='REPLAY'){setReplayRequested(false);cmd.playDataset();}
  else if(!snap.connection.replayChecking){setReplayRequested(false);}
 },[replayRequested,snap.connection.mode,snap.connection.replayChecking,cmd]);
 useEffect(()=>{sourceChannel.current?.postMessage({focus});},[snap.pomodoro,snap.focusQuiet,snap.pending.length]);
 const [wantChest,setWantChest]=useState(false);
 const [h3cue,setH3cue]=useState<H3Cue|null>(null);
 const h3seq=useRef(0);
 const showH3=(kind:H3Prop)=>setH3cue({kind,id:++h3seq.current});
 const clearH3=useCallback(()=>setH3cue(null),[]);
 const [scene,setScene]=useState<DesktopScene>(()=>!core()&&new URLSearchParams(location.search).get('scene')==='exterior'?'exterior':core()||new URLSearchParams(location.search).get('desktop-loop')==='1'?'main':'archive');
 const {items:actions,parked}=useHearthActions();
 const [actionFall,setActionFall]=useState(false);
 const [actionRecover,setActionRecover]=useState(false);
 const lastVisibleWaits=useRef<readonly string[]>([]);
 useEffect(preloadFishAttention,[]);
 const shownAttention=useRef(false);
 const playedActions=useRef(new Set(seenActions()));
 const [away,setAway]=useState(false);
 const [home,setHome]=useState<DesktopReturn|null>(null);
 const sawOpening=useRef(false);
 const managed = scene==='main' && snap.rooftopActive && snap.excursion !== null;
 const attentionRoom=scene==='main'&&!managed&&!away&&!home&&!snap.current;
 const connections=useFishConnections(snap.archive,source.mode==='LIVE'&&source.status==='connected',Boolean(core()));
 const allTiles=fishLayout(connections,actions,parked);
 const waiting=allTiles.filter(f=>f.phase==='waiting');
 const legacy=waiting.length===1&&waiting[0].app==='pi';
 const attention=attentionRoom&&legacy;
 const fishTiles=scene==='main'&&!managed&&!away&&!home
  ?allTiles.filter(f=>f.phase==='waiting'?attentionRoom:(!snap.current||f.app!=='deeplurk'&&f.app!=='pytorch')):[];
 const fishSignature=JSON.stringify(fishTiles);
 useEffect(()=>{sourceChannel.current?.postMessage({fishTiles:JSON.parse(fishSignature)});},[sourceChannel,fishSignature]);
 useLayoutEffect(()=>{
  const previous=lastVisibleWaits.current;
  lastVisibleWaits.current=attention?(waiting[0]?.issueIds??[]):[];
  if(!attentionRoom||attention){setActionRecover(false);return;}
  // A batch can end only if none of the previously visible requests still exists.
  // Shelving a live item or leaving the room is not a resolution.
  if(previous.length&&!waiting.length&&!actions.some(x=>previous.includes(x.id))&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   setActionRecover(true);
  }
 },[attentionRoom,attention,actions,parked]);
 useEffect(()=>{
  if(!actionRecover)return;
  const timer=window.setTimeout(()=>setActionRecover(false),ATTENTION_RECOVERY_MS);
  return()=>window.clearTimeout(timer);
 },[actionRecover]);
 const recovering=attentionRoom&&!attention&&actionRecover;
 useEffect(()=>{
  if(!attention){shownAttention.current=false;setActionFall(false);return;}
  const fresh=actions.filter(x=>waiting[0]?.issueIds.includes(x.id)&&!playedActions.current.has(x.id));
  if(fresh.length){
   const batch=fresh.map(x=>x.id);
   batch.forEach(id=>playedActions.current.add(id));
   rememberActionCues(batch);
   if(!shownAttention.current)setActionFall(true);
  }
  shownAttention.current=true;
 },[attention,actions,parked]);
 useEffect(()=>{
  if(!actionFall)return;
  const timer=window.setTimeout(()=>setActionFall(false),ATTENTION_INTRO_MS);
  return()=>window.clearTimeout(timer);
 },[actionFall]);
 useEffect(()=>{
  const publish=(ready:boolean)=>{attentionReady.current=ready;sourceChannel.current?.postMessage({attentionReady:ready});};
  if(!attention){publish(false);return;}
  if(attentionReady.current)return;
  // The native clear-through region only exists once the wall displays the mark.
  const delay=window.matchMedia('(prefers-reduced-motion: reduce)').matches?40:actionFall?ATTENTION_READY_MS:60;
  const timer=window.setTimeout(()=>publish(true),delay);
  return()=>window.clearTimeout(timer);
 },[attention,actionFall,sourceChannel]);
 useEffect(()=>{
  if(!home)return;
  const timer=window.setTimeout(()=>setHome(null),RETURN_MS+40);
  return()=>window.clearTimeout(timer);
 },[home]);
 const nativeRun=useRef(false);
 useEffect(()=>{
  if(!core() || nativeRun.current===managed)return;
  nativeRun.current=managed;
  void tell('set_managed_run',{active:managed});
 },[managed]);
 useMailbox<string[]>('hearth:wall-action','take_wall', actions => {
  for(const action of actions){
   switch(action){
    case 'window':
      showH3('window');cmd.setDesktopExterior(true);setScene('exterior');setHome(null);setActionFall(false);setWantChest(false);ui.resetArchiveUi();break;
    case 'window-back':
      clearH3();setScene('main');cmd.setDesktopExterior(false);setAway(false);break;
    case 'hall':
      clearH3();cmd.requestScene('main');setScene('main');setWantChest(false);sawOpening.current=false;ui.resetArchiveUi();break;
    case 'archive':
      showH3('archive');cmd.requestScene('archive');setScene('archive');setWantChest(false);sawOpening.current=false;setHome(null);ui.resetArchiveUi();break;
    case 'focus':case 'daybook':
      showH3(action);break;
    case 'run':
      clearH3();setScene('run');setHome(null);setAway(true);break;
    case 'normal':case 'interrupted':
      setScene('main');setAway(false);setHome({at:performance.now(),kind:action});break;
    case 'chest':
     if(!ui.catalogOpen || ui.catalogFilter.verdict!=='accepted') sawOpening.current=false;
     setWantChest(true);
     if(ui.chest.phase!=='closing')ui.openChest();
     break;
    case 'scrolls':case 'rejected':case 'menu':
     setWantChest(false);sawOpening.current=false;
     if(ui.drawerEventId)ui.closeDrawer();
     ui.openScrollBasket(action==='rejected'?'rejected':'all');
     break;
    case 'read': ui.openDrawer('wall-animation-only','scroll');break;
    case 'unread': ui.closeDrawer(); break;
    case 'close':
     setWantChest(false);sawOpening.current=false;
     ui.closeDrawer();ui.closeCatalog();break;
   }
  }
 });
 useEffect(()=>{
  if(!wantChest)return;
  if(ui.chest.phase==='closed_hold'&&!sawOpening.current){ui.openChest();return;}
  if(ui.isOpeningChest || ui.chest.phase==='opening')sawOpening.current=true;
  if(ui.catalogOpen && ui.catalogFilter.verdict==='accepted' && (ui.chest.phase==='open_hold'||ui.chest.phase==='opening')){
   setWantChest(false);void tell('chest_ready');
  }
 },[wantChest,ui]);
 const down=source.mode==='LIVE' && source.status==='disconnected';
 return <div data-v7-wall data-wall-scene={scene} data-source-mode={source.mode??'idle'} data-live-state={source.status} className="pointer-events-none h-full w-full"><Stage>
  {scene==='exterior'?<HearthExterior/>:scene==='archive'?<ArchiveRoom archiveOnly hideHotspots />:<>
   <HearthDesktopMain away={away} returning={home} attention={attention||recovering||(!snap.current&&fishTiles.length>0)} suppressFoxRest={scene!=='main'||actions.length>0||recovering}/>
   {scene==='run'&&<DesktopRun onDone={kind=>void tell('finish_run',{kind})} onRelease={()=>void tell('release_run')}/>}
   {scene==='main'&&snap.excursion&&<div className="absolute inset-0" data-managed-rooftop={managed?snap.excursion.phase:undefined}>
    <RooftopRun key={snap.excursion.id} excursion={snap.excursion} active={managed} current={snap.current} liveDown={down}
      desktopControl={Boolean(core())} onDesktopRelease={()=>void tell('release_run')} onArrived={id=>cmd.completeExcursionReturn(id)}/>
   </div>}
  </>}
  <FishConnections tiles={fishTiles} legacy={legacy}/>
  {(attention||recovering)&&<FishAttention drop={actionFall} recover={recovering}/>}
  {scene==='main'&&!managed&&snap.current?.focusDelivery&&<div key={snap.current.startedAt} className="hearth-daybook-courier" data-focus-courier aria-hidden="true">
   <img src="/assets/characters/dragon/wake/frames/frame_0000.png" alt="" className="hearth-courier-asleep"/>
   <img src="/assets/characters/dragon/wake/frames/frame_0046.png" alt="" className="hearth-courier-awake"/>
  </div>}
  {scene==='main'&&!managed&&snap.pomodoro.mode!=='idle'&&<div className="hearth-room-timer"><FocusClock view={focus} compact/></div>}
  {h3cue&&!managed&&<H3RoomMotion key={h3cue.id} cue={h3cue} done={clearH3}/>}
  <HearthPurpose scene={managed?'managed':scene}/>
 </Stage></div>;
}
export function ArchiveWallV7(){return <UiProvider><WallpaperDriver/></UiProvider>}

const daybookNotesKey='hearth.v1.daybookNotes';
const seenPacketKey='hearth.v1.daybookSeen';
function readSeenPacket(){
 try {return Number(localStorage.getItem(seenPacketKey))||0;} catch{return 0;}
}
function readDaybookNotes():Record<string,string>{
 try {
  const raw=JSON.parse(localStorage.getItem(daybookNotesKey)??'{}');
  return Object.fromEntries(Object.entries(raw).filter((pair):pair is [string,string]=>{const [day,note]=pair;return /^\d{4}-\d{2}-\d{2}$/.test(day)&&typeof note==='string';}));
 } catch {return {};}
}
function daybookResults(records:readonly ArchiveRecord[]):HearthResult[]{
 const items=new Map<string,HearthResult>();
 for(const {event,origin} of records.filter(isFocusResult)){
  const a=event.artifact;
  if(a)items.set(artifactKey(a),{id:event.event_id,title:a.title,summary:a.summary,url:a.source_url,origin:origin??'deeplurk'});
 }
 return [...items.values()].reverse();
}

export function ArchiveEntriesV7(){
 const root=useRef<HTMLDivElement>(null);
 const {focusDaybook}=useEngineSnapshot();
 const {items:entryActions}=useHearthActions();
 const [seenPacket,setSeenPacket]=useState(readSeenPacket);
 useEffect(()=>{
  const sync=(e:StorageEvent)=>{if(e.key===seenPacketKey)setSeenPacket(readSeenPacket());};
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 const hasDelivery=(focusDaybook.packet?.at??0)>seenPacket;
 const {t,lang}=useI18n(),zh=lang.startsWith('zh');
 const grokNotice=useGrokNotice();
 const grokLabel=grokNoticeLabel(grokNotice,t,t('scene.grokPeek'));
 const [scene,setScene]=useState<DesktopScene|'managed'>(()=>core()?'main':'archive');
 const [entrySource,setEntrySource]=useState<SourceStatus>({mode:null,status:'off'});
 const [showAttention,setShowAttention]=useState(false);
 const [fishTiles,setFishTiles]=useState<readonly FishTile[]>([]);
 const entryChannel=useSourceChannel(e=>{
  if(e.data?.status)setEntrySource(e.data);
  if(typeof e.data?.attentionReady==='boolean')setShowAttention(e.data.attentionReady);
  if(Array.isArray(e.data?.fishTiles))setFishTiles(e.data.fishTiles);
 });
 useEffect(()=>{entryChannel.current?.postMessage({action:'status'});},[entryChannel]);
 useMailbox<DesktopScene|'managed'>('hearth:scene','current_scene',setScene);
 const purpose=useHearthPurpose(scene);
 useLayoutEffect(()=>{
  const el=root.current,b=core();if(!el||!b)return;
  let alive=true,inFlight=false,frame=0;
  const sync=()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(async()=>{
    if(inFlight||!alive)return;
    inFlight=true;
    const pins=Array.from(el.querySelectorAll<HTMLElement>('[data-pin]')).map(node=>{
     const r=node.getBoundingClientRect(),d=devicePixelRatio;
     return {node, scale:r.width/node.offsetWidth||1,
      area:{id:node.dataset.pin as Entry,x:Math.floor(r.left*d),y:Math.floor(r.top*d),w:Math.ceil(r.right*d)-Math.floor(r.left*d),h:Math.ceil(r.bottom*d)-Math.floor(r.top*d)}};
    });
    try{
     const effective=await b.invoke<Area[]>('set_entry_regions',{scene,entries:pins.map(x=>x.area)});
     if(!alive)return;
     for(const {node,area,scale} of pins){
      const applied=effective.find(x=>x.id===area.id),button=node.firstElementChild as HTMLElement;
      button.style.visibility=applied?'visible':'hidden';
      if(applied&&!node.hasAttribute('data-fixed-object')){
       const fac=devicePixelRatio*scale;
       button.style.translate=`${(applied.x-area.x)/fac}px ${(applied.y-area.y)/fac}px`;
       if(area.id==='grok'){
        button.style.width=applied.w/fac+'px';
        button.style.height=applied.h/fac+'px';
       }
      }
     }
    }catch(e){if(alive)console.error(e);}
    finally{inFlight=false;}
   });
  };
  const ro=new ResizeObserver(sync);ro.observe(el);if(el.firstElementChild)ro.observe(el.firstElementChild);
  window.addEventListener('resize',sync);const poll=window.setInterval(sync,800);sync();
  return()=>{alive=false;ro.disconnect();window.removeEventListener('resize',sync);window.clearInterval(poll);cancelAnimationFrame(frame);};
 },[scene,lang]);
 const open=(id:Entry)=>core()?void tell('open_entry',{id}):location.assign('?v7=popup-v7&entry='+id);
 const propPin=(id:Waymark)=>{
  const {x,y,w,h}=waymarks[id],{text,label}=waymarkText(id,zh);
  return <span key={id} data-pin={id} style={{left:x,top:y,width:w,height:h}} className="room-waymark-anchor">
   <button type="button" data-entry={id} aria-label={label} className="room-waymark" onClick={()=>open(id)}>
    <WaymarkFace id={id} caption={text}/>
   </button>
  </span>;
 };
 const object=(id:Entry,x:number,y:number,w:number,h:number,label:string,kind:string,delivery=false,extra?:ReactNode)=>
  <span data-pin={id} data-fixed-object className="room-waymark-anchor" style={{left:x,top:y,width:w,height:h}}>
   <button type="button" className={'hearth-object hearth-object-'+kind} data-entry={id} aria-label={label}
    onPointerEnter={e=>purpose.move(e,label)} onPointerMove={e=>purpose.move(e,label)}
    onPointerLeave={purpose.clear} onPointerCancel={purpose.clear} onClick={()=>{purpose.clear();open(id);}}>
    {delivery&&<i className="hearth-object-delivery" aria-hidden="true"/>}
   </button>
   {extra}
  </span>;
 const pin=(id:Entry,x:number,y:number,label:string,icon:'scroll'|'chest'|'flame'|'back')=>
  <span key={id} data-pin={id} style={{left:x,top:y}} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap">
   <button type="button" data-entry={id} aria-label={label} onClick={()=>open(id)} className="pointer-events-auto focus-ring inline-flex items-center justify-center rounded-md border border-[#8d744c] bg-[#251b2deb] px-3 py-2 text-[#eed7a6] hover:bg-[#49304a]"><RoomPointMarker label={label} icon={icon}/></button>

  </span>;
 return <div ref={root} data-v7-entries className="h-full w-full">
  <Stage transparent>
   {scene==='archive'&&<>
    {object('hall',122,302,209,346,zh?'回主厅':'Return to hearth','corridor')}
    {object('scrolls',558,522,126,158,zh?'翻阅卷轴':'Browse scrolls','basket')}
    {object('rejected',1524,492,124,137,zh?'翻阅退回件':'Browse returned scrolls','basket')}
    {object('chest',1371,639,215,142,zh?'打开入藏卷轴':'Open collected scrolls','vault')}
    {object('sessions',949,374,156,112,zh?'查看会话记录':'View session log','ledger')}
   </>}
   {scene==='main'&&object('grok',359,651,131,139,grokLabel,'character',false,<GrokAnchorNotice/>)}
   {scene==='main'&&object('penguin',465,427,124,163,zh?'看看待审来稿':'See the review tray','character')}
   {scene==='main'&&object('claude',1310,527,154,221,zh?'读 Claude 的批注':'Read Claude’s notes','character')}
   {scene==='main'&&(entrySource.mode==='LIVE'&&entrySource.status==='disconnected'
      ?object('fox',873,478,166,146,zh?'查看连接状态':'Check the connection','character')
      :object('fox',994,636,235,158,zh?'查看连接状态':'Check the connection','character'))}
   {scene==='main'&&object('window',154,50,345,371,zh?'看窗外':'Look out the window','window')}
   {scene==='exterior'&&<span data-pin="window-back" className="room-waymark-anchor" style={{left:151,top:844,width:168,height:48}}>
    <button type="button" className="room-waymark hearth-exterior-back" data-entry="window-back" onClick={()=>open('window-back')}>
      <i aria-hidden="true">‹</i><span>{zh?'回主厅':'Back to hearth'}</span>
    </button>
   </span>}
   {scene==='main'&&object('menu',1253,146,128,288,zh?'打开设置':'Open settings','shelf')}
   {scene==='main'&&object('archive',1280,438,91,76,zh?'打开宝箱，进入档案室':'Open chest and enter archive','chest')}
   {scene==='main'&&object('daybook',158,433,303,105,hasDelivery?(zh?'炉边日簿，有新卷轴':'Hearth journal, new scroll'):(zh?'炉边日簿':'Hearth journal'),'desk',hasDelivery)}
   {scene==='main'&&object('focus',737,205,374,267,zh?'打开番茄钟':'Open Pomodoro','focus')}
   {scene==='main'&&fishTiles.filter(f=>f.phase!=='busy'&&f.phase!=='leaving').map(f=>{
    const solePi=f.phase==='waiting'&&f.app==='pi'&&fishTiles.filter(x=>x.phase==='waiting').length===1;
    if(solePi&&!showAttention)return null;
    const id=solePi?'action-alert':fishEntry(f.app);
    const label=fishRouteLabel(f,zh);
    const item=f.issueIds.length===1?entryActions.find(a=>a.id===f.issueIds[0]):undefined;
    const box=solePi?ATTENTION_MARK:f.rect;
    const activate=()=>{
     purpose.clear();
     const fallback=()=>open(id);
     if(item&&item.kind!=='error'&&(item.url||item.returnable)){
      void launchHearthAction(item.id).then(ok=>{if(!ok)fallback();});return;
     }
     if(!f.issueIds.length&&f.app==='pi'&&core()){
      void core()!.invoke('open_idle_hearth_pi').catch(fallback);return;
     }
     fallback();
    };
    return <span key={id} data-pin={id} className="room-waymark-anchor" style={{left:box.x,top:box.y,width:box.w,height:box.h}} data-fixed-object>
     <button type="button" className="hearth-object hearth-object-attention" data-entry={id}
       data-fish-route={f.app} aria-label={label} onPointerEnter={e=>purpose.move(e,label)} onPointerMove={e=>purpose.move(e,label)}
       onPointerLeave={purpose.clear} onPointerCancel={purpose.clear} onClick={activate}/>
    </span>;
   })}
   {scene==='managed'&&propPin('menu')}
   {(scene==='run'||scene==='managed')&&pin('takeover',820,56,zh?'接手键盘':'Take keyboard','flame')}
   {(scene==='run'||scene==='managed')&&pin('release',1020,56,zh?'交还键盘':'Release keyboard','back')}
   {scene==='run'&&pin('recall',1240,56,zh?'召回小肥鱼':'Call her home','scroll')}
   {scene==='run'&&pin('abort',1480,56,zh?'🗿 中断返程':'🗿 Interrupted return','back')}
  </Stage>
 </div>;
}

function Popup(){
 const ui=useUi(), cmd=useEngineCommands(), snap=useEngineSnapshot();
 const {lang,t}=useI18n(), zh=lang.startsWith('zh');
 const [entry,setEntry]=useState<Entry>('scrolls');
 const [panelOpen,setPanelOpen]=useState(false);
 const taskHook=useHearthActions(true,true);
 const [panelRevision,setPanelRevision]=useState(0);
 const [play,setPlay]=useState(false);
 const replay = () => {
  if(shared){tellSource('replay');return;}
  if(snap.connection.mode==='REPLAY')cmd.playDataset();
  else {cmd.setConnectionMode('REPLAY');setPlay(true);}
 };
 const [desktopSource,setDesktopSource]=useState<SourceStatus>({mode:null,status:'off'});
 const [desktopFocus,setDesktopFocus]=useState<FocusView|null>(null);
 const channel=useSourceChannel(e=>{
  if(e.data?.status)setDesktopSource(e.data);
  if(e.data?.focus?.timer && typeof e.data.focus.quiet==='boolean')setDesktopFocus(e.data.focus);
 });
 const tellSource=(action:string)=>channel.current?.postMessage({action});
 const shared=Boolean(core())||new URLSearchParams(location.search).get('paired')==='1';
 useEffect(()=>{if(shared){cmd.refreshSharedArchive();tellSource('status');tellSource('focus-status');}},[entry,shared,cmd]);
 const close=()=>{setPanelOpen(false);ui.closeDrawer();void tell('hide_panel');};
 const [impVisible,setImpVisible]=useState(true);
 const petCommand=(action:string)=>void core()?.invoke<boolean>('imp_command',{action}).then(setImpVisible).catch(console.error);
 useEffect(()=>{if(entry==='menu')petCommand('status');},[entry]);

 const action=(id:Entry)=>{
  ui.closeDrawer();setEntry(id);setPanelOpen(true);setPanelRevision(n=>n+1);
  ui.setCatalogFilter({verdict:id==='chest'?'accepted':id==='rejected'?'rejected':'all',source:'all'});
  ui.setCatalogOpen(true);
 };
 useMailbox<Entry>('hearth:panel-entry','take_panel_entry',action);
 useEffect(()=>{
  if(core())return;
  const id=new URLSearchParams(location.search).get('entry') as Entry;
  if(['scrolls','chest','rejected','menu','focus','daybook','actions','action-alert','sessions'].includes(id)||characterEntry(id)||entryFish(id))action(id);
 },[]);
 useEffect(()=>{
  if(!play)return;
  if(snap.connection.mode==='REPLAY'){setPlay(false);cmd.playDataset();}
  else if(!snap.connection.replayChecking&&!snap.connection.replayAvailable)setPlay(false);
 },[play,snap.connection.mode,snap.connection.replayChecking,snap.connection.replayAvailable,cmd]);
 const lastDrawer=useRef<string|null>(null);
 useEffect(()=>{
  if(ui.drawerEventId===lastDrawer.current)return;
  const old=lastDrawer.current;lastDrawer.current=ui.drawerEventId;
  if(ui.drawerEventId && entry!=='chest')void tell('panel_to_wall',{action:'read'});
  else if(old){
   void tell('panel_to_wall',{action:'unread'});
   Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-scroll]')).find(button=>button.dataset.scroll===old)?.focus({preventScroll:true});
  }
 },[ui.drawerEventId,entry]);
 useEffect(()=>{
  const e=(ev:KeyboardEvent)=>{if(ev.key==='Escape'&&!ev.defaultPrevented&&!ui.drawerEventId)close();};
  window.addEventListener('keydown',e);return()=>window.removeEventListener('keydown',e);
 });
 const now=useNow(15_000), day=localDay(now);
 const [notes,setNotes]=useState(readDaybookNotes);
 const saveNote=(value:string)=>{
  const updated={...readDaybookNotes()};
  if(value.trim())updated[day]=value;else delete updated[day];
  try {localStorage.setItem(daybookNotesKey,JSON.stringify(updated));setNotes(updated);return true;}
  catch{return false;}
 };
 const packet=snap.focusDaybook.packet;
 useEffect(()=>{
  if(!panelOpen||entry!=='daybook'||!packet||!snap.archive.some(r=>packet.ids.includes(r.event.event_id)&&isFocusResult(r)))return;
  try{localStorage.setItem(seenPacketKey,String(packet.at));}catch{/* A failed write only leaves the dot visible. */}
 },[entry,panelOpen,packet,snap.archive]);
 const heading=t(entry==='chest'?'archive.tab.chest':entry==='rejected'?'verdict.rejected':'archive.tab.scrolls');
 const selectedFish=entryFish(entry);
 const [bindings,setBindings]=useState(loadFishBindings);
 const connectApp=core()?async(app:FishApp)=>{
  const result=await core()!.invoke<AppConnection>('connect_hearth_app',{app});
  if((result==='started'||result==='reused')&&app!=='pi'&&launchableFish(app)){
   bindFish(app,true);setBindings(loadFishBindings());
  }
  return result;
 }:undefined;
 const archiveVisible=!['menu','focus','daybook'].includes(entry)&&!characterEntry(entry);
 const sourceLabel=desktopSource.mode==='LIVE'?({
  connected:zh?'LIVE · 已连接':'LIVE · Connected', connecting:zh?'LIVE · 连接中':'LIVE · Connecting',
  disconnected:zh?'LIVE · 断线重试':'LIVE · Reconnecting', off:'LIVE',
 })[desktopSource.status]:desktopSource.mode==='REPLAY'?'REPLAY':zh?'未连接':'Not connected';
 return <main data-v7-popup data-v7-current-entry={entry} data-archive-edition={archiveVisible?entry:undefined} className="desktop-folio desktop-folio-paper flex h-full flex-col overflow-hidden">
  {entry==='menu'&&<div className="min-h-0 flex-1 overflow-y-auto">
   <ArchiveSettings key={panelRevision} connectApp={connectApp} openLocal={()=>action('grok')} close={close} replay={replay} quit={()=>void tell('exit_desktop')} pet={petCommand}
     impVisible={impVisible} source={shared?{live:desktopSource.mode==='LIVE',status:desktopSource.status,label:sourceLabel,
       signal:tellSource}:undefined}/>
  </div>}
  {entry==='focus'&&<div className="min-h-0 flex-1 overflow-y-auto">
   <DesktopFocus close={close} view={shared?desktopFocus:{timer:snap.pomodoro,quiet:snap.focusQuiet,buffered:snap.pending.length}}
     setMode={mode=>shared?channel.current?.postMessage({action:'focus-mode',mode}):cmd.setPomodoroMode(mode)}
     setQuiet={quiet=>shared?channel.current?.postMessage({action:'focus-quiet',quiet}):cmd.setFocusQuiet(quiet)}/>
  </div>}
  {entry==='daybook'&&panelOpen&&<HearthDaybook close={close} day={day} rounds={snap.focusDaybook.rounds[day]??0}
   today={daybookResults(snap.archive.filter(r=>localDay(r.receivedAt)===day))}
   delivery={packet?daybookResults(snap.archive.filter(r=>packet.ids.includes(r.event.event_id))):[]}
   note={notes[day]??''} onSave={saveNote}
   history={[...new Set([...Object.keys(notes),...Object.keys(snap.focusDaybook.rounds)])].filter(d=>d<day).sort().reverse()
    .map(d=>({day:d,rounds:snap.focusDaybook.rounds[d]??0,note:notes[d]??''}))}/>}
  {characterEntry(entry)&&panelOpen&&!ui.drawerEventId&&<CharacterCard key={entry+':'+panelRevision} character={entry} close={close}
   records={snap.archive} connection={shared?desktopSource:{mode:snap.connection.mode,status:snap.connection.live.status}}
   reconnect={()=>{if(shared)tellSource('connect');else cmd.reconnectLive();}}
   viewSky={()=>{if(core()){void tell('panel_to_wall',{action:'stargaze'});setPanelOpen(false);}else location.assign('?v7=wall-v7&desktop-loop=1&scene=exterior');}}
   openRecord={id=>ui.openDrawer(id,'scroll')} openConnect={()=>action('menu')}/>}
  {selectedFish&&panelOpen&&<div className="archive-sessions min-h-0 flex-1 overflow-y-auto" data-fish-source={selectedFish}>
   <header><h1>{FISH_LABEL[selectedFish]}</h1><button type="button" onClick={close}>{zh?'关闭':'Close'}</button></header>
   {bindings.includes(selectedFish)&&<button type="button" onClick={()=>{bindFish(selectedFish,false);setBindings(loadFishBindings());}}>
    {zh?'不再显示空闲角色':'Hide idle fish'}
   </button>}
   <ArchiveSessions page="sessions" source={selectedFish} records={snap.archive} hook={taskHook} onOpen={launchHearthAction}/>
  </div>}
  {archiveVisible&&!selectedFish&&<div className="min-h-0 flex-1 overflow-hidden" hidden={Boolean(ui.drawerEventId)}>
    <ArchiveFolio key={entry+':'+panelRevision} entry={entry==='chest'||entry==='rejected'?entry:'scrolls'} heading={heading} close={close} replay={replay}
      initialPage={entry==='action-alert'||entry==='actions'||entry==='sessions'?'sessions':'scrolls'}
      sessions={<ArchiveSessions page="sessions" records={snap.archive} hook={taskHook} onOpen={launchHearthAction}/>}
      undo={<ArchiveSessions page="undo" records={snap.archive} hook={taskHook} onOpen={launchHearthAction}/>}/>
   </div>}
  {ui.drawerEventId && <ProvenanceDrawer folio/>}
 </main>;
}
export function ArchivePopupV7(){return <UiProvider><Popup/></UiProvider>}
