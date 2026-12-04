import {useEffect,useRef,useState} from 'react';
import {useReducedMotion} from 'motion/react';
import './HearthExterior.css';

const media='/assets/hearth-window/';
type Phase='loading'|'playing'|'still';

export function WindowMark(){
 return <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
  <path d="M4 17V9a6 6 0 0 1 12 0v8H4Zm6-14v14M4 10h12M2.5 17.5h15"/>
 </svg>;
}

export function HearthExterior(){
 const reduce=useReducedMotion()===true;
 const [phase,setPhase]=useState<Phase>('loading');
 const video=useRef<HTMLVideoElement>(null);
 const showStill=reduce||phase==='still';
 useEffect(()=>{
  if(showStill||phase!=='loading')return;
  // A corrupted or blocked video must never trap a visitor on a blank wall.
  const timer=window.setTimeout(()=>setPhase('still'),2800);
  return()=>window.clearTimeout(timer);
 },[showStill,phase]);
 useEffect(()=>{
  if(showStill||!video.current)return;
  const el=video.current;
  let active=true;
  el.play().catch(()=>{if(active)setPhase('still');});
  return()=>{active=false;el.pause();};
 },[showStill]);
 return <div className="hearth-exterior" data-hearth-exterior data-exterior-phase={showStill?'still':phase} aria-hidden="true">
  <img src={media+'cliff-orbit-rest.webp'} className="hearth-exterior-hold" alt="" draggable={false}/>
  {!showStill&&<video ref={video} className="hearth-exterior-orbit" src={media+'cliff-orbit-360.mp4'} poster={media+'cliff-orbit-first.webp'}
   muted playsInline preload="auto" onPlaying={()=>setPhase('playing')} onEnded={()=>setPhase('still')} onError={()=>setPhase('still')}/>}
 </div>;
}
