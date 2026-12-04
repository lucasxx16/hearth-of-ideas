import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream,readFileSync,statSync,writeFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright-core';
const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json','.webm':'video/webm','.webp':'image/webp','.mp4':'video/mp4'};
const server=createServer((req,res)=>{
 const uri=new URL(req.url,'http://localhost'),p=resolve(root,'.'+decodeURIComponent(uri.pathname==='/'?'/index.html':uri.pathname));
 try {if(!p.startsWith(root+sep))throw Error();
 const {size}=statSync(p),m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||''),from=m?Number(m[1]):0,to=m&&m[2]?Math.min(size-1,Number(m[2])):size-1;
 if(from>=size||from>to){res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return;}
 res.writeHead(m?206:200,{'Content-Type':types[extname(p)]||'application/octet-stream','Content-Length':to-from+1,'Accept-Ranges':'bytes',...(m?{'Content-Range':'bytes '+from+'-'+to+'/'+size}:{})});
 const file=createReadStream(p,{start:from,end:to});res.on('close',()=>file.destroy());file.pipe(res);
 }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const base='http://127.0.0.1:'+server.address().port;
const context=await browser.newContext({locale:'en-US',reducedMotion:'reduce',viewport:{width:374,height:395}});
const errors=[];
await context.addInitScript(()=>{
 class FakeChannel{constructor(){this.onmessage=()=>{}};}
 window.calls=[];
 window.panelSlot=null;
 window.actionFixture=[];
 window.piArchiveFixture=[];
 window.connectError=null;
 window.chatCancelled=false;
 window.appResult='reused';
 window.__TAURI__={core:{Channel:FakeChannel,invoke:async(cmd,args)=>{
  window.calls.push([cmd,args]);
  if(cmd==='read_hearth_actions')return window.actionFixture;
  if(cmd==='read_hearth_action_history')return window.piArchiveFixture;
  if(cmd==='read_pytorch_reports')return [];
  if(cmd==='current_scene')return 'main';
  if(cmd==='set_entry_regions')return args.entries;
  if(cmd==='take_panel_entry'){const value=window.panelSlot;window.panelSlot=null;
 window.actionFixture=[];return value;}
  if(cmd==='backend_connect'){
   if(window.connectError)throw window.connectError;
   return {models:['qwen2.5:0.5b','qwen3:4b'],connection:'started'};
  }
  if(cmd==='backend_chat_start'){
   const channel=args.onEvent;
   setTimeout(()=>channel.onmessage({type:'delta',text:'Hello'}),40);
   setTimeout(()=>channel.onmessage({type:'delta',text:' local'}),80);
   setTimeout(()=>channel.onmessage({type:'done',reason:'stop'}),120);
   return undefined;
  }
  if(cmd==='backend_chat_cancel'){window.chatCancelled=true;return undefined;}
  if(cmd==='probe_hearth_monitor')return {status:'blocked'};
  if(cmd==='connect_hearth_app')return window.appResult;
  if(cmd==='imp_command')return false;
  return undefined;
 }}};
});
const open=async(path,slot)=>{
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(path+': '+e.message));
 await page.addInitScript(value=>{window.panelSlot=value;},slot);
 await page.goto(base+path);
 return page;
};
try{
 const entries=await open('/?v7=entries-v7',null);
 await entries.locator('[data-entry=menu]').waitFor();
 assert.equal(await entries.locator('[data-entry=window],[data-entry=window-back]').count(),0,'disabled exterior has no desktop hit region');
 const fishPanel=await open('/?v7=popup-v7&paired=1','fish-dsh');
 const fishClose=fishPanel.getByRole('button',{name:'Close',exact:true});
 await fishClose.waitFor();
 await fishPanel.locator('[data-fish-source=dsh]').waitFor();
 assert.equal(await fishPanel.getByRole('button',{name:'Hide idle fish'}).count(),0);
 const hit=await fishClose.boundingBox();
 assert.ok(hit&&hit.width>=34&&hit.height>=34&&hit.x>240&&hit.y>=4&&hit.x+hit.width<=374,'close is large, labeled and inside the native panel bounds');
 await fishClose.click();
 await fishPanel.locator('[data-v7-popup]').waitFor({state:'detached'});
 assert.equal(await fishPanel.evaluate(()=>window.calls.filter(r=>r[0]==='hide_panel').length),1);
 await fishPanel.evaluate(()=>{window.panelSlot='fish-dsh';window.dispatchEvent(new Event('hearth:panel-entry'));});
 await fishClose.waitFor();
 await fishClose.focus();
 await fishPanel.keyboard.press('Escape');
 await fishPanel.locator('[data-v7-popup]').waitFor({state:'detached'});
 assert.equal(await fishPanel.evaluate(()=>window.calls.filter(r=>r[0]==='hide_panel').length),2);
 await fishPanel.close();
 let menu=await open('/?v7=popup-v7&paired=1','menu');
 await menu.locator('[data-connect-apps]').waitFor();
 assert.equal(await menu.locator('html').getAttribute('lang'),'en');
 assert.equal(await menu.locator('[data-archive-settings] h2').first().textContent(),'Connect Apps');
 assert.equal(await menu.locator('[data-backend-connect]').isDisabled(),true,'Connect needs an explicit backend choice');
 assert.equal(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='backend_connect').length),0,'opening Settings must not spawn');
 assert.equal(await menu.locator('[data-unified-app-select]').count(),1);
 assert.equal(await menu.locator('[data-app-select]').count(),0);
 const options=await menu.locator('[data-unified-app-select] option').evaluateAll(xs=>xs.map(x=>x.value));
 assert.deepEqual(options,['','ollama','pi','claude-code','dsh','opencode-cli'],'only shipped connection routes appear');
 await menu.locator('[data-unified-app-select]').selectOption('pi');
 assert.equal(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='connect_hearth_app').length),0,'preview Pi does not start anything');
 await menu.locator('[data-backend-connect]').click();
 await menu.locator('[data-app-connect-result="reused"]').waitFor();
 assert.deepEqual(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='connect_hearth_app').at(-1)),['connect_hearth_app',{app:'pi'}]);
 // A normal choice or wait state must not look or announce itself as a failure.
 for(const result of ['choose_session','session_pending','needs_manual','unavailable']){
  await menu.evaluate(value=>{window.appResult=value;},result);
  await menu.locator('[data-backend-connect]').click();
  const notice=menu.locator('[data-app-connect-result="'+result+'"]');
  await notice.waitFor();
  assert.equal(await notice.getAttribute('role'),result==='unavailable'?'alert':'status');
  assert.equal(await notice.getAttribute('class'),result==='unavailable'?'connect-apps-error':'connect-apps-hint');
  assert.equal(await menu.locator('[data-backend-connect]').isEnabled(),true);
 }
 await menu.evaluate(()=>{window.appResult='started';});
 await menu.locator('[data-unified-app-select]').selectOption('claude-code');
 await menu.locator('[data-backend-connect]').click();
 await menu.locator('[data-app-connect-result="started"]').waitFor();
 await menu.locator('[data-unified-app-select]').selectOption('dsh');
 for(const status of ['dsh_reused','dsh_started','dsh_port_busy']){
  await menu.evaluate(value=>{window.appResult=value;},status);
  await menu.locator('[data-backend-connect]').click();
  const notice=menu.locator('[data-app-connect-result="'+status+'"]');
  await notice.waitFor();
  assert.match(await notice.textContent(),/3080/);
  assert.equal(await notice.getAttribute('role'),status==='dsh_port_busy'?'alert':'status');
 }
 assert.deepEqual(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='connect_hearth_app').at(-1)),['connect_hearth_app',{app:'dsh'}]);
 await menu.locator('[data-unified-app-select]').selectOption('opencode-cli');
 for(const status of ['started','opencode_resumed','opencode_open','opencode_choose']){
  await menu.evaluate(value=>{window.appResult=value;},status);
  await menu.locator('[data-backend-connect]').click();
  const notice=menu.locator('[data-app-connect-result="'+status+'"]');
  await notice.waitFor();
  assert.equal(await notice.getAttribute('role'),'status');
 }
 assert.deepEqual(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='connect_hearth_app').at(-1)),['connect_hearth_app',{app:'opencode-cli'}]);
 await menu.locator('[data-backend-select]').selectOption('ollama');
 assert.equal(await menu.locator('[data-backend-connect]').isDisabled(),false);
 assert.equal(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='backend_connect').length),0,'preview must not spawn');
 await menu.locator('[data-backend-connect]').click();
 await menu.locator('[data-grok-ask]').waitFor();
 assert.deepEqual(await menu.locator('[data-grok-model-select] option').allTextContents(),['qwen2.5:0.5b','qwen3:4b']);
 assert.equal(await menu.evaluate(()=>window.calls.filter(x=>x[0]==='backend_connect').length),1);
 await entries.locator('[data-grok-notice="choose_model"]').waitFor();
 await entries.locator('[data-entry="grok"]').click();
 assert.deepEqual(await entries.evaluate(()=>window.calls.filter(x=>x[0]==='open_entry').at(-1)),['open_entry',{id:'grok'}]);

 const grok=menu;
 await grok.locator('[data-grok-ask]').waitFor();
 assert.equal(await grok.locator('[data-grok-view-sky]').count(),0,'disabled exterior is not offered by Grok');
 assert.equal(await grok.locator('[data-grok-model-select]').inputValue(),'qwen2.5:0.5b');
 assert.equal(await grok.locator('[data-grok-megaphone-state]').count(),0,'no megaphone before real text');
 await grok.locator('[data-grok-prompt]').fill('Hello');
 await grok.locator('[data-grok-send]').click();
 await grok.locator('[data-grok-megaphone-state]').waitFor();
 await grok.waitForFunction(()=>document.querySelector('[data-grok-answer] p')?.textContent==='Hello local');
 assert.equal(await grok.locator('[data-grok-answer] p').textContent(),'Hello local');
 await grok.waitForFunction(()=>document.querySelector('[data-grok-send]')?.disabled===false);

 // Remount Grok in the same native popup: past turns must remain available.
 await grok.evaluate(()=>{window.panelSlot='menu';window.dispatchEvent(new Event('hearth:panel-entry'));});
 await grok.locator('[data-unified-app-select]').waitFor();
 await grok.locator('[data-unified-app-select]').selectOption('ollama');
 await grok.locator('[data-backend-connect]').click();
 await grok.locator('[data-grok-ask]').waitFor();
 assert.equal(await grok.locator('[data-grok-answer] p').textContent(),'Hello local');
 await grok.locator('[data-grok-prompt]').fill('Follow-up');
 await grok.locator('[data-grok-send]').click();
 const history=await grok.evaluate(()=>window.calls.filter(r=>r[0]==='backend_chat_start').at(-1)[1].history);
 assert.deepEqual(history,[{user:'Hello',assistant:'Hello local'}]);
 await grok.waitForFunction(()=>document.querySelector('[data-grok-send]')?.disabled===false);
 await grok.evaluate(()=>{window.panelSlot='menu';window.dispatchEvent(new Event('hearth:panel-entry'));});
 await menu.locator('[data-unified-app-select]').selectOption('ollama');
 await menu.evaluate(()=>{window.connectError='port_in_use';});
 await menu.locator('[data-backend-connect]').click();
 await menu.locator('[data-connect-error="port_in_use"]').waitFor();
 await entries.locator('[data-grok-notice="error"]').waitFor();
 const grokError=await open('/?v7=popup-v7&paired=1','grok');
 await grokError.locator('[data-grok-error-detail="port_in_use"]').waitFor();
 assert.match(await grokError.locator('[data-grok-error-detail]').textContent(),/Error code: port_in_use/);
 await grokError.locator('[data-grok-error-picker]').click();
 await grokError.locator('[data-connect-apps]').waitFor();

 const sessions=await open('/?v7=popup-v7&paired=1','sessions');
 await sessions.evaluate(()=>{window.piArchiveFixture=[{id:'pi-task-qa',state:'task_completed',updated_at:Date.now()}];});
 const completedTask=sessions.locator('[data-pi-history=task_completed]');
 await completedTask.waitFor();
 assert.match(await completedTask.textContent(),/Pi.*Task completed/);
 await sessions.locator('[data-task-sample]').click();
 await sessions.locator('[data-task-id]').first().waitFor();
 const originalTitle=await sessions.locator('[data-task-id] strong').first().textContent();
 await sessions.locator('[data-task-id]').first().click();
 await sessions.locator('[data-task-detail]').waitFor();
 await sessions.locator('[data-task-title]').fill('Renamed fixture');
 await sessions.locator('[data-task-rename]').click();
 await sessions.waitForFunction(title=>document.querySelector('[data-task-detail] strong')?.textContent===title,'Renamed fixture');
 await sessions.locator('[data-task-undo]').click();
 await sessions.waitForFunction(title=>document.querySelector('[data-task-detail] strong')?.textContent===title,originalTitle);
 assert.equal(await sessions.locator('[data-task-event][data-task-kind="undo"]').count(),1);
 await sessions.locator('[data-task-checkpoint]').click();
 await sessions.locator('[data-task-restore]').first().waitFor();
 await sessions.locator('[data-task-restore]').first().click();
 await sessions.locator('[data-task-origin]').waitFor();
 assert.match(await sessions.locator('[data-task-origin]').textContent(),/Restored from checkpoint/);
 assert.equal(await sessions.locator('[data-task-detail] .task-trail-meta').textContent().then(x=>x.includes('LOCAL draft')),true);
 assert.equal(await sessions.locator('[data-task-detail] .task-trail-meta').textContent().then(x=>x.includes('LOCAL')),true);
 const taskIds=await sessions.locator('[data-task-id]').count();
 assert.equal(taskIds>=2,true,'restore creates a new local draft and keeps the parent');

 const wall=await open('/?v7=wall-v7',null);
 const fishFixtures=[
  {id:'test-pi',app:'pi',kind:'question',title:'Pi test question',url:'',returnable:true},
  {id:'test-pytorch',app:'pytorch',kind:'error',title:'Training failed',url:''},
  {id:'test-ollama',app:'ollama',kind:'error',title:'Grok only',url:''}
 ];
 for(const page of [wall,entries])await page.evaluate(data=>{window.actionFixture=data;},fishFixtures);
 await wall.locator('[data-fish-source-mark="pi"]').waitFor();
 await wall.locator('[data-fish-source-mark="pytorch"]').waitFor();
 assert.equal(await wall.locator('[data-fish-source-mark="ollama"]').count(),0);
 assert.deepEqual(await wall.locator('[data-fish-tier]').evaluateAll(xs=>xs.map(x=>x.dataset.fishTier)),['0','1']);
 assert.deepEqual(await wall.locator('[data-fish-source-mark]').evaluateAll(xs=>xs.map(x=>[x.offsetWidth,x.offsetHeight])),[[80,111],[80,111]]);
 await entries.locator('[data-fish-route="pytorch"]').click();
 assert.deepEqual(await entries.evaluate(()=>window.calls.filter(x=>x[0]==='open_entry').at(-1)),['open_entry',{id:'fish-pytorch'}]);
 const source=await open('/?v7=popup-v7&paired=1','fish-pytorch');
 await source.evaluate(data=>{window.actionFixture=data;},fishFixtures);
 await source.locator('[data-fish-source="pytorch"] [data-archive-action="test-pytorch"]').waitFor();
 assert.equal(await source.locator('[data-archive-action="test-pi"]').count(),0);
 assert.equal(await source.locator('[data-archive-action="test-ollama"]').count(),0);
 for(const page of [wall,entries])await page.evaluate(data=>{window.actionFixture=data;},fishFixtures.slice(1));
 await wall.locator('[data-fish-source-mark="pi"]').waitFor({state:'detached'});
 assert.equal(await wall.locator('[data-fish-source-mark="pytorch"]').count(),1);
 for(const [name,page] of [['menu',menu],['grok',grok],['sessions',sessions]]){
  const text=await page.locator('body').evaluate(el=>el.innerText);
  const cjk=text.match(/[\u4e00-\u9fff]+/g);
  if(cjk)console.log('CJK',name,[...new Set(cjk)].slice(0,20));
  assert.equal(/[\u4e00-\u9fff]/.test(text),false,name+' must not fall back to Chinese');
 }
 writeFileSync('checks/hearth22-integration-receipt.json',JSON.stringify({date:new Date().toISOString(),checks:['english-default','one-combined-app-picker','existing-or-new-app-dispatch','grok-reopen-retains-turns','explicit-picker','no-spawn-before-connect','fixture-model-list','grok-decision-bubble','grok-stream-megaphone','grok-error-details','archive-rename-undo','checkpoint-restore-local-draft','multi-fish-stack-original-mark-size','source-specific-error','independent-resolution','local-inference-not-a-fish'],errors},null,2));
 assert.deepEqual(errors,[]);
 console.log('PASS: Hearth22 integration browser checks');
}finally{
 await browser.close();
 server.close();
}