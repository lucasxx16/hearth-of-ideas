import {useEffect,useRef,useState} from 'react';
import {OCCLUDERS, ROOM_W, ROOM_H} from '../../assets/layout';
import {useWeatherTarget,WEATHER_STATES,type Weather} from '../../desktop/weather-preference';
import {preloadBaseImage} from './layers';
import {RainWindow} from './vfx';
import {Z} from './characters';
import {createWeatherPainter,preparePlates,weatherMix,weatherPulse,weatherWeight,type Plates} from './weather-painter';

let ready:Promise<Plates>|undefined;
function loadWeather(){
 ready??=Promise.all(WEATHER_STATES.map(m=>preloadBaseImage(m==='rain'?'/assets/rooms/hearth-main.png': '/assets/rooms/weather-'+m+'.webp')))
 .then(all=>preparePlates(Object.fromEntries(WEATHER_STATES.map((m,i)=>[m,all[i]!])) as Record<Weather,CanvasImageSource>))
 .catch(e=>{ready=undefined;throw e;});
 return ready;
}
const resolution={width:1280,height:720};
const style={width:ROOM_W,height:ROOM_H};
function occluderPath(){
 const path=new Path2D();
 for(const polygon of [OCCLUDERS.fireplaceFrame,OCCLUDERS.chairFront]){
  polygon.forEach((p,i)=>i===0?path.moveTo(p.x*resolution.width/ROOM_W,p.y*resolution.height/ROOM_H):path.lineTo(p.x*resolution.width/ROOM_W,p.y*resolution.height/ROOM_H));
  path.closePath();
 }
 return path;
}
export function HallWeather({still}:{still:boolean}){
 const target=useWeatherTarget();
 const [plates,setPlates]=useState<Plates>();
 const [visible,show]=useState(false);
 const base=useRef<HTMLCanvasElement>(null),fg=useRef<HTMLCanvasElement>(null);
 const weights=useRef(weatherWeight(target));
 useEffect(()=>{
  let alive=true;void loadWeather().then(p=>{if(alive)setPlates(p);}).catch(()=>undefined);
  return()=>{alive=false;};
 },[]);
 useEffect(()=>{
  const canvas=base.current,front=fg.current;
  if(!plates||!canvas||!front)return;
  const ctx=canvas.getContext('2d',{alpha:false}), fc=front.getContext('2d');
  if(!ctx||!fc)return;
  const paint=createWeatherPainter(ctx,plates), clip=occluderPath();
  const from=weights.current,since=performance.now(),changed=from[target]<.999;
  let last=-Infinity,frame=0,lastVisibility=false;
  const draw=(ms:number)=>{
   const elapsed=ms-since;
   weights.current=still?weatherWeight(target):weatherMix(from,target,elapsed);
   paint(still?0:ms/1000,weights.current,!still&&target==='storm'&&changed?weatherPulse((elapsed-1350)/1000):0);
   fc.save();fc.clip(clip);fc.drawImage(canvas,0,0);fc.restore();
   if(elapsed>=2150||still)canvas.dataset.weatherSettled=target;
   else delete canvas.dataset.weatherSettled;
  };
  const active=()=>!still&&!document.hidden;
  const tick=(now:number)=>{
   if(now-last>=1000/24){draw(now);last=now;}
   if(active()&&(target!=='sun'||last-since<2150))frame=requestAnimationFrame(tick);
  };
  const sync=()=>{
   if(active()&&!lastVisibility){draw(performance.now());frame=requestAnimationFrame(tick);}
   else if(!active()){cancelAnimationFrame(frame);}
   lastVisibility=active();
  };
  if(active())sync();else draw(performance.now());
  show(true);
  document.addEventListener('visibilitychange',sync);
  return()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',sync);};
 },[plates,target,still]);
 const cls='pointer-events-none absolute inset-0 select-none';
 return <>
  {!visible&&<RainWindow/>}
  <canvas ref={base} {...resolution} className={cls} style={{...style,zIndex:1,visibility:visible?'visible':'hidden'}} aria-hidden data-hall-weather={visible?'ready':'fallback'} data-weather-target={target}/>
  <canvas ref={fg} {...resolution} className={cls} style={{...style,zIndex:Z.occluder+1,visibility:visible?'visible':'hidden'}} aria-hidden/>
 </>;
}

