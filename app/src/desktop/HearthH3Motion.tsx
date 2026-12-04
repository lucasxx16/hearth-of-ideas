import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {useReducedMotion} from 'motion/react';
import './HearthH3Motion.css';

export type H3Prop='archive'|'focus'|'daybook'|'window';
export type H3Cue={kind:H3Prop;id:number};
const root='/assets/hearth-h3/';
const props:Record<H3Prop,{name:string;x:number;y:number;transition?:number}> = {
 archive:{name:'room-chest',x:1199,y:252,transition:760},
 focus:{name:'room-fireplace',x:701,y:105},
 daybook:{name:'room-journal',x:123,y:226},
 window:{name:'room-window',x:116,y:0,transition:680},
};
const sha='02f4e2e659640445d40a78de0f494a9025e23cd82c8f4d876fd1a9daeb871b27';
let manifest:Promise<ReadonlySet<string>>|undefined;
function readClips(){
 return manifest??=fetch(root+'sources.json').then(async res=>{
  if(!res.ok)return new Set<string>();
  const value=await res.json();
  if(value?.referenceRoomSHA256!==sha||!Array.isArray(value.files))return new Set<string>();
  return new Set<string>(value.files.map((f:{file?:string})=>f.file).filter((f:unknown)=>typeof f==='string'&&/^(room|wardrobe)-[a-z0-9-]+\.webm$/.test(f)));
 }).catch(()=>new Set<string>());
}
function useClip(name:string){
 const [present,setPresent]=useState(false);
 useEffect(()=>{
  let active=true;void readClips().then(files=>{if(active)setPresent(files.has(name+'.webm'));});
  return()=>{active=false;};
 },[name]);
 return present;
}

export function H3RoomMotion({cue,done}:{cue:H3Cue;done:()=>void}){
 const reduce=useReducedMotion()===true;
 const src=props[cue.kind],present=useClip(src.name);
 const media=useRef<HTMLVideoElement>(null);
 const [playing,setPlaying]=useState(false);
 // The cue is cosmetic: a route is never blocked for either motion or decode.
 useEffect(()=>{
  const timer=window.setTimeout(done,reduce?0:src.transition??3400);
  return()=>window.clearTimeout(timer);
 },[done,reduce,src.transition]);
 if(reduce||!present)return null;
 return <div
  aria-hidden="true" data-h3-prop={cue.kind} data-h3-playing={playing||undefined}
  className={src.transition?'hearth-h3-transition':'hearth-h3-prop'}
  style={src.transition?{'--h3-exit':src.transition+'ms'} as CSSProperties:undefined}>
  {src.transition&&<img className="hearth-h3-hall" src="/assets/rooms/hearth-main.png" alt="" draggable={false}/>}
  <video ref={media} src={root+src.name+'.webm'} muted playsInline autoPlay preload="auto"
   style={{left:src.x,top:src.y,width:448,height:448}}
   className="hearth-h3-prop-video"
   onLoadedMetadata={()=>{if(media.current&&src.transition)media.current.playbackRate=2;}}
   onPlaying={()=>setPlaying(true)} onEnded={done} onError={done}/>
 </div>;
}

export function H3Wardrobe({app,width}:{app:string;width:number}){
 const reduce=useReducedMotion()===true;
 const tag='wardrobe-'+app;
 const present=useClip(tag);
 const [done,setDone]=useState(false);
 const [playing,setPlaying]=useState(false);
 useEffect(()=>{
  const timeout=window.setTimeout(()=>setDone(true),3800);
  return()=>window.clearTimeout(timeout);
 },[]);
 if(reduce||!present||done)return null;
 const scale=width*1.30;
 return <video data-h3-wardrobe={app} data-h3-playing={playing||undefined} className="hearth-h3-wardrobe" aria-hidden="true"
  width={scale} style={{bottom:-scale*55/448}} autoPlay muted playsInline preload="auto" src={root+tag+'.webm'}
  onPlaying={()=>setPlaying(true)} onEnded={()=>setDone(true)} onError={()=>setDone(true)}/>;
}
