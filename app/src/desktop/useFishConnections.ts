import {useEffect,useRef,useState} from 'react';
import type {ArchiveRecord} from '../engine/types';
import {fishBindingKey,loadFishBindings,type FishApp,type FishConnection,type FishPhase} from './fish-connections';

type Run={seq:number;at:number;phase:FishPhase;cue:string};
function sourceOf(r:ArchiveRecord):'pytorch'|'deeplurk'|null{
 if(r.origin==='pytorch')return 'pytorch';
 return r.dataSource==='live'?'deeplurk':null;
}
const doneFor=1050, leaveFor=1800;
type PiMotion={id:string;phase:'idle'|'busy'|'done';at:number;expires_at:number};
type PiCore={invoke<T>(name:string):Promise<T>};
export function piConnection(leases:readonly PiMotion[],now:number,floor:number):FishConnection|null{
 const live=leases.filter(r=>r.expires_at>now).sort((a,b)=>b.at-a.at);
 const chosen=live.find(r=>r.phase==='busy')??live[0];
 if(!chosen)return null;
 const age=now-chosen.at;
 const phase=chosen.phase==='busy'?(age<leaveFor&&chosen.at>=floor?'leaving':'busy'):
  chosen.phase==='done'&&age<doneFor&&chosen.at>=floor?'done':'idle';
 return {app:'pi',phase,cue:chosen.id+':'+chosen.at};
}
export function useFishConnections(records:readonly ArchiveRecord[],deepLive:boolean,enabled:boolean){
 const [bound,setBound]=useState(loadFishBindings);
 const [clock,tick]=useState(Date.now);
 const [pi,setPi]=useState<readonly PiMotion[]>([]);
 useEffect(()=>{
  const bridge=(window as Window&{__TAURI__?:{core?:PiCore}}).__TAURI__?.core;
  if(!enabled||!bridge)return;
  let running=true,timer=0;
  const poll=async()=>{
   try{const value=await bridge.invoke<PiMotion[]>('read_hearth_pi_motion');if(running&&Array.isArray(value))setPi(value);}
   catch{/* An absent receipt or bridge must never imply a completed agent run. */}
   finally{if(running)timer=window.setTimeout(poll,420);}
  };
  void poll();return()=>{running=false;window.clearTimeout(timer);};
 },[enabled]);
 const floor=useRef(Date.now());
 useEffect(()=>{
  if(!enabled)return;
  const refresh=()=>setBound(loadFishBindings());
  const storage=(e:StorageEvent)=>{if(e.key===fishBindingKey||e.key===null)refresh();};
  window.addEventListener('storage',storage);window.addEventListener('hearth:fish-bindings',refresh);
  const timer=window.setInterval(()=>tick(Date.now()),250);
  return()=>{window.clearInterval(timer);window.removeEventListener('storage',storage);window.removeEventListener('hearth:fish-bindings',refresh);};
 },[enabled]);
 if(!enabled)return [];
 const runs=new Map<FishApp,Run>();
 const now=Math.max(clock,Date.now());
 const pytorchSeen=records.some(r=>r.origin==='pytorch');
 // Historical events do not replay cues when a wallpaper starts.
 for(const record of records){
  const source=sourceOf(record);
  if(!source||source==='deeplurk'&&!deepLive||record.receivedAt<floor.current)continue;
  const phase:FishPhase|null=record.event.type==='research.started'?'leaving':record.event.type==='research.progress'?'busy':record.event.type==='research.completed'?'done':record.event.type==='research.failed'?'idle':null;
  if(phase===null)continue;
  const prev=runs.get(source);
  if(prev&&prev.seq>=record.seq)continue;
  // Progress can arrive before the departure has cleared the chimney.
  const shown=phase==='busy'&&prev?.phase==='leaving'&&now-prev.at<leaveFor?prev:{seq:record.seq,at:record.receivedAt,phase,cue:record.event.event_id};
  runs.set(source,{...shown,seq:record.seq});
 }
 const active=new Set<FishApp>(bound.filter(x=>x!=='pi'));
 if(deepLive)active.add('deeplurk');if(pytorchSeen)active.add('pytorch');
 const get=(app:FishApp):FishConnection=>{
  const r=runs.get(app);if(!r)return {app,phase:'idle'};
  const dt=now-r.at;
  return {app,cue:r.cue,phase:r.phase==='leaving'&&dt>=leaveFor?'busy':r.phase==='done'&&dt>=doneFor?'idle':r.phase};
 };
 const connected=piConnection(pi,now,floor.current);
 return [...(connected?[connected]:[]),...[...active].map(get)];
}
