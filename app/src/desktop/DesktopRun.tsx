import { useEffect,useRef,useState } from 'react';
import { RooftopRun } from '../components/rooftop/RooftopRun';
import type { ExcursionReturnKind,ExcursionState } from '../engine/types';

type Command='takeover'|'release'|'recall'|'abort';
const practice=():ExcursionState=>({id:1,startedAt:Date.now(),source:'test',theme:'windmeadow',phase:'out'});
export function DesktopRun({onDone,onRelease}:{onDone:(kind:ExcursionReturnKind)=>void;onRelease:()=>void}){
 const [run,setRun]=useState(practice);
 const done=useRef(false);
 useEffect(()=>{
  const command=(event:Event)=>{
   const action=(event as CustomEvent<Command>).detail;
   if(action!=='recall'&&action!=='abort')return;
   setRun(x=>{
    if(x.phase==='homing')return x;
    const now=Date.now(),kind=action==='recall'?'normal':'interrupted';
    return {...x,phase:'homing',homing:{eventId:'desktop-practice',eventType:kind==='normal'?'research.completed':'research.failed',kind,source:'test',since:now,deadlineAt:now+15000}};
   });
  };
  window.addEventListener('hearth:run-command',command);
  return()=>window.removeEventListener('hearth:run-command',command);
 },[]);
 return <div data-v9-game className="absolute inset-0">
  <RooftopRun excursion={run} active current={null} liveDown={false}
   desktopControl onDesktopRelease={onRelease}
   onArrived={()=>{if(!done.current){done.current=true;onDone(run.homing?.kind??'normal');}}}/>
 </div>;
}

