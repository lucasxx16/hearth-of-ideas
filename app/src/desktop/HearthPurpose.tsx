import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {ROOM_W,ROOM_H} from '../assets/layout';

const channelName='hearth22-room-purpose';
type Hint={kind:'hint';title:string;x:number;y:number;scene:string};
type Signal=Hint|{kind:'clear'};
export function useHearthPurpose(scene:string){
 const channel=useRef<BroadcastChannel|null>(null);
 const frame=useRef(0);
 const entered=useRef<Signal|null>(null);
 useEffect(()=>{
  const c=new BroadcastChannel(channelName);channel.current=c;
  const clear=()=>{cancelAnimationFrame(frame.current);frame.current=0;entered.current=null;c.postMessage({kind:'clear'});};
  window.addEventListener('blur',clear);
  window.addEventListener('pagehide',clear);
  return()=>{clear();window.removeEventListener('blur',clear);window.removeEventListener('pagehide',clear);channel.current=null;c.close();};
 },[scene]);
 const trans=(m:Signal)=>{
  entered.current=m;
  if(m.kind==='clear'){
   cancelAnimationFrame(frame.current);frame.current=0;channel.current?.postMessage(m);return;
  }
  if(frame.current)return;
  frame.current=requestAnimationFrame(()=>{frame.current=0;if(entered.current)channel.current?.postMessage(entered.current);});
 };
 const clear=()=>trans({kind:'clear'});
 const move=(e:PointerEvent<HTMLButtonElement>,title:string)=>{
  if(e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
  const r=e.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
  if(!r||!r.width||!r.height)return;
  trans({kind:'hint',title,x:(e.clientX-r.left)*ROOM_W/r.width,y:(e.clientY-r.top)*ROOM_H/r.height,scene});
 };
 return {move,clear};
}
export function HearthPurpose({scene}:{scene:string}){
 const [hint,setHint]=useState<Hint|null>(null);
 useEffect(()=>{
  setHint(null);
  const c=new BroadcastChannel(channelName);
  c.onmessage=(e:MessageEvent<Signal>)=>setHint(e.data.kind==='hint'&&e.data.scene===scene?e.data:null);
  return()=>c.close();
 },[scene]);
 if(!hint||hint.scene!==scene)return null;
 return <span data-room-purpose className="hearth-purpose" aria-hidden="true"
  style={{left:Math.min(ROOM_W-8,Math.max(8,hint.x+(hint.x>ROOM_W-220?-14:15))),
   top:Math.min(ROOM_H-31,Math.max(4,hint.y+19)),translate:hint.x>ROOM_W-220?'-100% 0':undefined}}>{hint.title}</span>;
}

