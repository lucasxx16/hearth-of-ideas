import {useEffect,useRef,useState} from 'react';
import type {ArchiveRecord} from '../engine/types';
import type {FishApp,FishConnection,FishPhase} from './fish-connections';

type Run={seq:number;at:number;phase:FishPhase;cue:string};
function sourceOf(r:ArchiveRecord):'pytorch'|'deeplurk'|null{
 if(r.origin==='pytorch')return 'pytorch';
 return r.dataSource==='live'?'deeplurk':null;
}
const doneFor=1050, leaveFor=1800;
// PyTorch supplies run events but no persistent connected-session heartbeat.
export const PYTORCH_PROGRESS_LEASE_MS=90_000;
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
export function observedFishConnections(records:readonly ArchiveRecord[],pi:readonly PiMotion[],deepLive:boolean,now:number,floor:number,deepFloor=floor):FishConnection[]{
 const runs=new Map<FishApp,Run>();
 for(const record of records){
  const source=sourceOf(record);
  if(!source||source==='deeplurk'&&!deepLive||record.receivedAt<(source==='deeplurk'?deepFloor:floor))continue;
  const phase:FishPhase|null=record.event.type==='research.started'?'leaving':record.event.type==='research.progress'?'busy':record.event.type==='research.completed'?'done':record.event.type==='research.failed'||record.event.type==='system.disconnected'?'idle':null;
  if(phase===null)continue;
  const prev=runs.get(source);
  if(prev&&prev.seq>=record.seq)continue;
  // Early progress must not cut off the departure animation.
  const shown=phase==='busy'&&prev?.phase==='leaving'&&now-prev.at<leaveFor?prev:{seq:record.seq,at:record.receivedAt,phase,cue:record.event.event_id};
  runs.set(source,{...shown,seq:record.seq});
 }
 const connections:FishConnection[]=[];
 const piAlive=piConnection(pi,now,floor);
 if(piAlive)connections.push(piAlive);
 const get=(app:'deeplurk'|'pytorch',r?:Run):FishConnection=>{
  if(!r)return {app,phase:'idle'};
  const dt=now-r.at;
  return {app,cue:r.cue,phase:r.phase==='leaving'&&dt>=leaveFor?'busy':r.phase==='done'&&dt>=doneFor?'idle':r.phase};
 };
 const torch=runs.get('pytorch');
 if(torch&&torch.phase!=='idle'&&now-torch.at<(torch.phase==='done'?doneFor:PYTORCH_PROGRESS_LEASE_MS)){
  connections.push(get('pytorch',torch));
 }
 if(deepLive)connections.push(get('deeplurk',runs.get('deeplurk')));
 // A historical launch flag is not liveness. Claude and DSH receive independent
 // pending action receipts; opening those apps alone is not a persistent binding.
 return connections;
}
export function useFishConnections(records:readonly ArchiveRecord[],deepLive:boolean,enabled:boolean){
 const [clock,tick]=useState(Date.now);
 const [pi,setPi]=useState<readonly PiMotion[]>([]);
 const [deepFloor,setDeepFloor]=useState(Date.now);
 const floor=useRef(Date.now());
 useEffect(()=>{
  if(!deepLive)setDeepFloor(Date.now());
 },[deepLive]);
 useEffect(()=>{
  const bridge=(window as Window&{__TAURI__?:{core?:PiCore}}).__TAURI__?.core;
  if(!enabled||!bridge)return;
  let running=true,timer=0;
  const poll=async()=>{
   try{const value=await bridge.invoke<PiMotion[]>('read_hearth_pi_motion');if(running&&Array.isArray(value))setPi(value);}
   catch{/* Last evidence naturally expires; a bridge error is not a completed run. */}
   finally{if(running)timer=window.setTimeout(poll,420);}
  };
  void poll();return()=>{running=false;window.clearTimeout(timer);};
 },[enabled]);
 useEffect(()=>{
  if(!enabled)return;
  const timer=window.setInterval(()=>tick(Date.now()),250);
  return()=>window.clearInterval(timer);
 },[enabled]);
 return enabled?observedFishConnections(records,pi,deepLive,Math.max(clock,Date.now()),floor.current,deepFloor):[];
}
