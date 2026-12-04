import {useEffect,useRef,useState} from 'react';
import {useReducedMotion} from 'motion/react';

type Clip='idle'|'reaction'|'left'|'right';
type Cel={url:string;x:number;y:number;w:number;h:number};
const root='./assets/characters/imp/';
type ImpWindow=Window & {__TAURI__?:{core:{invoke:(name:string,args:Record<string,unknown>)=>Promise<unknown>}}};
const clipEvent=(clip:Clip)=>new CustomEvent('hearth:imp-demo',{detail:clip});
const load=async(clip:Clip):Promise<Cel[]>=>{
 const uri=root+clip+'/';
 const r=await fetch(uri+'cels.tsv');
 if(!r.ok)throw Error('Missing imp clip '+clip);
 return (await r.text()).trim().split(/\r?\n/).map(line=>{
  const [file,x,y,w,h]=line.split('\t');
  return {url:uri+file,x:Number(x),y:Number(y),w:Number(w),h:Number(h)};
 });
};
export function DesktopImp(){
 const reduce=useReducedMotion();
 const [clips,setClips]=useState<Partial<Record<Clip,Cel[]>>>({});
 const [play,setPlay]=useState<{clip:Clip;at:number}>({clip:'idle',at:0});
 const [frame,setFrame]=useState(0);
 const available=useRef<Partial<Record<Clip,Cel[]>>>({});
 const wanted=useRef<Clip>('idle');
 useEffect(()=>{
  let alive=true;
  const preload=async(clip:Clip)=>{
   const frames=await load(clip);
   await Promise.all(frames.map(f=>{const img=new Image();img.src=f.url;return img.decode().catch(()=>{});}));
   if(!alive)return;
   available.current[clip]=frames;
   setClips(c=>({...c,[clip]:frames}));
   if(clip!=='idle'&&wanted.current===clip){setFrame(0);setPlay({clip,at:performance.now()});}
  };
  void preload('idle').then(()=>Promise.all([preload('reaction'),preload('left'),preload('right')])).catch(console.error);
  return()=>{alive=false;};
 },[]);
 useEffect(()=>{
  const cue=(event:Event)=>{
   const clip=(event as CustomEvent<string>).detail;
   if(clip!=='left'&&clip!=='right'&&clip!=='idle'&&clip!=='reaction')return;
   if(clip==='reaction'&&(reduce||wanted.current!=='idle'||!available.current.reaction?.length))return;
   wanted.current=clip;
   if(available.current[clip]?.length){
    setFrame(0);setPlay({clip,at:performance.now()});
   }
  };
  const wake=()=>cue(clipEvent('left'));
  window.addEventListener('hearth:imp-attention',wake);
  window.addEventListener('hearth:imp-demo',cue);
  return()=>{window.removeEventListener('hearth:imp-demo',cue);window.removeEventListener('hearth:imp-attention',wake);};
 },[reduce]);
 useEffect(()=>{
  const len=clips[play.clip]?.length;
  if(!len)return;
  const idle=play.clip==='idle';
  const start=play.at||performance.now();
  if(reduce&&idle){setFrame(0);return;}
  const fps=idle?3:24;
  const step=()=>{
   const i=Math.floor((performance.now()-start)*fps/1000);
   if(!idle&&(i>=len||(reduce&&play.clip==='reaction'))){
    wanted.current='idle';setPlay({clip:'idle',at:performance.now()});setFrame(0);return;
   }
   setFrame(reduce&&!idle?Math.min(48,len-1):i%len);
  };
  step();
  const id=window.setInterval(step,idle?110:24);
  return()=>clearInterval(id);
 },[play,clips,reduce]);
 const f=clips[play.clip]?.[frame]??clips[play.clip]?.[0];
 const clickable=play.clip==='idle'&&Boolean(f);
 useEffect(()=>{
  const native=(window as ImpWindow).__TAURI__?.core;
  void native?.invoke('set_imp_clickable',{active:clickable}).catch(console.error);
 },[clickable]);
 return <div data-desktop-imp={play.clip} className="pointer-events-none absolute inset-0 overflow-hidden">
  {clickable&&<button type="button" aria-label="唤醒契约小恶魔 / Wake the Contract Imp"
   className="pointer-events-auto absolute z-10 cursor-pointer border-0 bg-transparent p-0"
   style={{left:288/512*100+'%',top:101/288*100+'%',width:147/512*100+'%',height:140/288*100+'%'}}
   onClick={()=>window.dispatchEvent(clipEvent('reaction'))}/>}
  {f&&<img alt="" draggable={false} src={f.url} decoding="sync" className="absolute block max-w-none"
    style={{left:f.x/512*100+'%',top:f.y/288*100+'%',width:f.w/512*100+'%',height:f.h/288*100+'%'}}/>}
 </div>;
}

