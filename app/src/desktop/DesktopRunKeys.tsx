import {useEffect} from 'react';

const controls=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS','Space','ShiftLeft','ShiftRight','KeyX','KeyZ','KeyJ','KeyK']);
export function DesktopRunKeys(){
 useEffect(()=>{
  const core=(window as Window & {__TAURI__?:{core?:{invoke(name:string,args?:Record<string,unknown>):Promise<unknown>}}}).__TAURI__?.core;
  if(!core)return;
  const call=(name:string,args?:Record<string,unknown>)=>void core.invoke(name,args).catch(console.error);
  const forward=(event:KeyboardEvent)=>{
   if(!document.hasFocus())return;
   if(event.code==='Escape'&&event.type==='keydown'){event.preventDefault();call('release_run');return;}
   if(!controls.has(event.code)||event.ctrlKey||event.altKey||event.metaKey)return;
   event.preventDefault();
   if(!event.repeat)call('run_key',{code:event.code,down:event.type==='keydown'});
  };
  const blur=()=>call('release_run');
  window.addEventListener('keydown',forward);
  window.addEventListener('keyup',forward);
  window.addEventListener('blur',blur);
  return()=>{window.removeEventListener('keydown',forward);window.removeEventListener('keyup',forward);window.removeEventListener('blur',blur);};
 },[]);
 return <span aria-hidden/>;
}

