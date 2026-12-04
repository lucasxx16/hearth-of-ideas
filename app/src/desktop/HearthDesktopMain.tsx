import {useEffect,useState} from 'react';
import {useReducedMotion} from 'motion/react';
import {useReturnFrame} from '../components/scene/MainView';
import {MainHearthRoom} from '../components/scene/MainHearthRoom';
import {RETURN_MS} from '../engine/characters/scripts';
import {ChimneyReturnScreenLayer,ReturnBackdrop,returnCameraTransform} from '../components/scene/ChimneyReturn';
import {returnFrame,RETURN_PIVOT} from '../components/scene/chimney-return';
import type {ExcursionReturnKind} from '../engine/types';

export type DesktopReturn={at:number;kind:ExcursionReturnKind};
export function HearthDesktopMain({away,returning,attention=false,suppressFoxRest=false}:{away:boolean;returning:DesktopReturn|null;attention?:boolean;suppressFoxRest?:boolean}){
 const liveFrame=useReturnFrame();
 const [ms,setMs]=useState(0);
 const reduced=useReducedMotion()===true;
 useEffect(()=>{
  if(!returning)return;
  setMs(Math.max(0,performance.now()-returning.at));
  let id=0;
  const tick=(now:number)=>{
   const elapsed=Math.max(0,now-returning.at);
   setMs(Math.min(elapsed,RETURN_MS));
   if(elapsed<RETURN_MS)id=requestAnimationFrame(tick);
  };
  id=requestAnimationFrame(tick);
  return()=>cancelAnimationFrame(id);
 },[returning]);
 const f=returning&&ms<RETURN_MS?returnFrame(ms,reduced?'calm':'flip',returning.kind==='interrupted'?'interrupted':'empty'):liveFrame;
 return <div data-v8-hall data-v8-return={f?(returning?.kind ?? 'research'):undefined} className="absolute inset-0 overflow-hidden">
  {f?.backdrop&&<ReturnBackdrop/>}
  <div className="absolute inset-0" style={{transform:returnCameraTransform(f),transformOrigin:RETURN_PIVOT.x+'px '+RETURN_PIVOT.y+'px'}}>
   <MainHearthRoom desktopAway={away} hideFishForAttention={attention} suppressFoxRest={suppressFoxRest} hideHotspots externalImp returnFrame={f}/>
  </div>
  {f&&<ChimneyReturnScreenLayer frame={f}/>}
 </div>;
}
