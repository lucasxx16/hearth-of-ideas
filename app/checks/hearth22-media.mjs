import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';

const h3=existsSync('public/assets/hearth-h3/sources.json');
if(process.env.HEARTH_REQUIRE_H3==='1')assert.ok(h3,'H3 runtime asset bundle missing');
const server=await createServer({base:'/',server:{host:'127.0.0.1',port:0,strictPort:false}});
await server.listen();
const base=server.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
async function setup(reducedMotion='no-preference'){
 const context=await browser.newContext({locale:'en-US',reducedMotion,viewport:{width:1100,height:660}});
 await context.addInitScript(()=>{
  let scene='main',pending=[];
  const changes=new BroadcastChannel('hearth-motion-fixture');
  const apply=data=>{
   if(data==='window'||data==='window-back'){
    scene=data==='window'?'exterior':'main';
    window.dispatchEvent(new Event('hearth:scene'));
   }
   pending.push(data);
   window.dispatchEvent(new Event('hearth:wall-action'));
  };
  changes.onmessage=({data})=>apply(data);
  window.__TAURI__={core:{invoke:async(cmd,args)=>{
   if(cmd==='current_scene')return scene;
   if(cmd==='take_wall')return pending.splice(0);
   if(cmd==='open_entry'){apply(args.id);changes.postMessage(args.id);return;}
   if(cmd==='set_entry_regions')return args.entries;
   if(cmd==='read_hearth_actions'||cmd==='read_hearth_action_history'||cmd==='read_pytorch_reports')return [];
   return undefined;
  }}};
 });
 const wall=await context.newPage();
 const entries=await context.newPage();
 await Promise.all([wall.goto(base+'?v7=wall-v7'),entries.goto(base+'?v7=entries-v7')]);
 await wall.locator('[data-wall-scene=main]').waitFor();
 await entries.locator('[data-entry=window]').waitFor();
 return {context,wall,entries};
}
try{
 const {context,wall,entries}=await setup();
 await entries.locator('[data-entry=window]').click();
 await wall.locator('[data-exterior-phase=playing]').waitFor({timeout:8000});
 const media=wall.locator('[data-hearth-exterior] video');
 assert.match(await media.getAttribute('src'),/cliff-orbit-360\.mp4$/);
 const duration=await media.evaluate(v=>v.duration);
 assert.ok(duration>=9.9&&duration<=10.2,'expected continuous 10-second tour');
 if(h3){
  // Let the outside cue end, then exercise the room cue independently.
  await wall.locator('[data-h3-prop=window]').waitFor({state:'detached'});
 }
 await media.evaluate(v=>{v.playbackRate=4;});
 await wall.locator('[data-exterior-phase=still]').waitFor({timeout:7000});
 assert.match(await wall.locator('[data-hearth-exterior] img').getAttribute('src'),/cliff-orbit-rest\.webp$/);
 await entries.locator('[data-entry=window-back]').click();
 await wall.locator('[data-wall-scene=main]').waitFor();
 assert.equal(await wall.locator('[data-hearth-exterior]').count(),0);
 if(h3){
  await entries.locator('[data-entry=focus]').click();
  const cue=wall.locator('[data-h3-prop=focus][data-h3-playing=true]');
  await cue.waitFor({timeout:5000});
  const alpha=await cue.locator('video').evaluate(v=>{
   const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
   const g=c.getContext('2d');g.drawImage(v,0,0);
   return [g.getImageData(0,0,1,1).data[3],g.getImageData(c.width>>1,c.height>>1,1,1).data[3]];
  });
  assert.equal(alpha[0],0,'VP9 corner transparency');
  assert.ok(alpha[1]>20,'the video is not entirely transparent');
  await cue.waitFor({state:'detached',timeout:4500});
 }
 await context.route('**/cliff-orbit-360.mp4',r=>r.abort());
 await entries.locator('[data-entry=window]').click();
 await wall.locator('[data-exterior-phase=still]').waitFor({timeout:5000});
 await entries.locator('[data-entry=window-back]').click();
 await wall.locator('[data-wall-scene=main]').waitFor();
 await context.close();
 const reduced=await setup('reduce');
 await reduced.entries.locator('[data-entry=window]').click();
 await reduced.wall.locator('[data-exterior-phase=still]').waitFor();
 assert.equal(await reduced.wall.locator('[data-hearth-exterior] video').count(),0);
 assert.equal(await reduced.wall.locator('[data-h3-prop]').count(),0);
 await reduced.entries.locator('[data-entry=window-back]').click();
 await reduced.wall.locator('[data-wall-scene=main]').waitFor();
 await reduced.context.close();
 console.log('PASS exterior play/end/fallback/return/reduced motion; H3='+h3);
}finally{
 await browser.close();await server.close();
}
