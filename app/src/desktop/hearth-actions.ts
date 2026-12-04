import {useEffect,useState} from 'react';
import type {HearthAction} from './HearthActionHook';

type InboxCore={invoke<T=void>(name:string,args?:Record<string,unknown>):Promise<T>};
type PiHistory = {id:string; state:'answered'|'cancelled'|'timed_out'|'disconnected'|'task_started'|'task_completed'|'task_failed'|'task_cancelled'|'task_unconfirmed'; updated_at:number};
function actionCore(){return (window as Window&{__TAURI__?:{core?:InboxCore}}).__TAURI__?.core;}
const parkedKey='hearth.v1.actionParked';
const seenKey='hearth.v1.actionSeen';
const idOk=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id);
function ids(key:string):string[]{
 try{const x=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(x)?x.filter(idOk).slice(-256):[];}
 catch{return [];}
}
function writeIds(key:string,value:readonly string[]){
 try{localStorage.setItem(key,JSON.stringify(value.slice(-256)));}catch{/* Keep in-memory behavior. */}
}
export const seenActions=()=>ids(seenKey);
export const rememberActionCues=(items:readonly string[])=>writeIds(seenKey,[...new Set([...seenActions(),...items])]);
export async function launchHearthAction(id:string):Promise<boolean>{
 if(!idOk(id))return false;
 const b=actionCore();if(!b)return false;
 try{await b.invoke('open_hearth_action',{id});return true;}catch{return false;}
}

export function useHearthActions(enabled=true,withHistory=false){
 const [items,setItems]=useState<readonly HearthAction[]>([]);
 const [history,setHistory]=useState<readonly PiHistory[]>([]);
 const [parked,setParked]=useState(()=>ids(parkedKey));
 useEffect(()=>{
  const onStorage=(e:StorageEvent)=>{if(e.key===parkedKey)setParked(ids(parkedKey));};
  window.addEventListener('storage',onStorage);
  return()=>window.removeEventListener('storage',onStorage);
 },[]);
 useEffect(()=>{
  const b=actionCore();
  if(!enabled||!b)return;
  let active=true, timer=0;
  const poll=async()=>{
   try{
    const got=await b.invoke<HearthAction[]>('read_hearth_actions');
    if(active&&Array.isArray(got)){
     const incoming=got.filter(x=>x&&idOk(x.id)&&typeof x.title==='string'&&typeof x.url==='string'
       &&(x.expires_at==null||x.expires_at>Date.now()));
     setItems(prev=>JSON.stringify(prev)===JSON.stringify(incoming)?prev:incoming);
    }
   }catch{/* Inbox temporarily unavailable; next poll retries. */}
   if(withHistory&&active)try{
    const got=await b.invoke<PiHistory[]>('read_hearth_action_history');
    if(active&&Array.isArray(got))setHistory(prev=>JSON.stringify(prev)===JSON.stringify(got)?prev:got);
   }catch{/* Keep the most recently loaded history. */}
   if(active)timer=window.setTimeout(poll,1800);
  };
  void poll();
  return()=>{active=false;window.clearTimeout(timer);};
 },[enabled,withHistory]);
 const park=(id:string)=>{
  if(!idOk(id))return;
  const next=[...new Set([...parked,...ids(parkedKey),id])];
  writeIds(parkedKey,next);setParked(next);
 };
 const restore=(id:string)=>{
  const next=[...new Set([...parked,...ids(parkedKey)])].filter(x=>x!==id);
  writeIds(parkedKey,next);setParked(next);
 };
 const active=items.filter(x=>!parked.includes(x.id));
 return {items,history,parked,park,restore,urgent:active[0],activeCount:active.length};
}
