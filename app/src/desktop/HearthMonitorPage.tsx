import {useState} from 'react';

export type MonitorResult={status:'ready'|'partial'|'blocked';version?:string|null;loadedModels?:number|null;launchable?:boolean};
export type MonitorProbe=(app:string,target:string,launch:boolean)=>Promise<MonitorResult>;

const providers=[
 ['claude-code','Claude Code'],['codex-cli','Codex CLI'],['codex-desktop','Codex Desktop'],['cursor','Cursor'],
 ['kiro','Kiro'],['pi','Pi'],['dsh','DSH'],['pytorch','PyTorch'],['ollama','Ollama'],
] as const;
type AppId=(typeof providers)[number][0];

const details:Record<AppId,[string,string]>={
 'claude-code':['可以另开一条带监听的新会话；旧会话不动。','Hook loading verified in terminal. Open a new session; live permission dialogs are not verified.'],
 'codex-cli':['独立测试收到了提问事件，日常 CLI 会话还没挂接。','A test session reported a question. Existing CLI sessions are not connected.'],
 'codex-desktop':['能找到桌面版，尚未验证它能主动报送。','The desktop app was found, but it has not reported a waiting event.'],
 cursor:['能读到 Hook 配置，没证实它会报「等你回答」。','Hook configuration loads; a user-wait event is not verified.'],
 kiro:['这台装的版本未开放这个等待事件。','This installed version does not expose the waiting event.'],
 pi:['另开 Pi 会话。试输 /hearth-input；只有 Pi 弹出需要回答的对话框才提醒。','Open a new Pi session. Try /hearth-input; only a real Pi dialog triggers the reminder.'],
 dsh:['新开隔离 Web 会话才能接收提问和审批；已有会话不受影响。新会话可能需要单独登录。','Only a new isolated Web session reports questions and approvals. Existing sessions stay untouched; the new one may require sign-in.'],
 ollama:['只查看本机服务和已加载数量，不发提示词、不加载模型。','Read-only local service and loaded model count. No prompts or model loading.'],
 pytorch:['由训练脚本主动上报。不会附着到其他训练进程。','Your training script reports events; other processes stay untouched.'],
};
const labels:Record<MonitorResult['status'],[string,string]>={
 ready:['可用','Available'],partial:['待接通','Not connected'],blocked:['暂不可接','Unavailable'],
};
function parseApp(raw:string){
 const name=raw.trim().toLowerCase().replace(/[_-]/g,' ').replace(/\s+/g,' ');
 if(name==='claude')return providers[0];
 if(name==='codex')return providers[2];
 if(name==='torch')return providers[7];
 return providers.find(([id,label])=>name===id.replace(/-/g,' ')||name===label.toLowerCase());
}

type DeeplurkControl={live:boolean;status:string;label:string;signal(action:'connect'|'disconnect'):void};
export function HearthMonitorPage({zh,probe,deeplurk,picker=false}:{zh:boolean;probe?:MonitorProbe;deeplurk?:DeeplurkControl;picker?:boolean}){
 const [name,setName]=useState(''),[target,setTarget]=useState('');
 const [pending,setPending]=useState<'check'|'launch'|null>(null);
 const [notice,setNotice]=useState(''),[result,setResult]=useState<MonitorResult|null>(null);
 const app=parseApp(name);
 const isDeeplurk=name==='Deeplurk'&&Boolean(deeplurk);
 const done=Boolean(result);
 const run=async(launch:boolean)=>{
  if(pending||!probe)return;
  if(!app){setNotice(zh?'先选一个应用，或输入上面的名字。':'Choose an app or type one of its names.');return;}
  setPending(launch?'launch':'check');setNotice('');
  if(!launch)setResult(null);
  try{
   const reply=await probe(app[0],(app[0]==='ollama'||app[0]==='dsh')?'':target.trim(),launch);
   setResult(reply);
   if(launch)setNotice(zh?'已请求打开新会话，没替你发送消息。':'A new session was requested. No message was sent.');
  }catch(error){
   const badLink=String(error).includes('invalid task link');
   setNotice(badLink?(zh?'任务链接需指向支持的 ChatGPT 或 Flow 页面。':'Use a supported ChatGPT or Flow task link.')
    :(zh?'这次没能完成检查。应用设置没有被改动。':'The check could not finish. App settings were not changed.'));
  }finally{setPending(null);}
 };
 const choose=(value:string)=>{setName(value);setResult(null);setNotice('');};
 return <div className="hearth-watch-leaf" data-hearth-watch>
  <p className="hearth-watch-intro">{zh?'记下谁在等你，不替你做决定。':'See who needs you. Decisions stay yours.'}</p>
  {picker&&<label className="hearth-app-picker"><span>{zh?'应用':'App'}</span>
   <select data-app-select value={isDeeplurk?'Deeplurk':app?.[1]??''} disabled={Boolean(pending)} onChange={e=>{setTarget('');choose(e.currentTarget.value);}}>
    <option value="">{zh?'选择一个应用…':'Choose an app…'}</option>
    {deeplurk&&<option value="Deeplurk">Deeplurk</option>}
    {probe&&providers.map(([id,label])=><option key={id} value={label}>{label}</option>)}
   </select>
  </label>}
  {!picker&&<div className="hearth-watch-seals" aria-label={zh?'常用应用':'Apps'}>
   {providers.map(([id,label])=><button type="button" key={id} data-monitor-app={id} disabled={Boolean(pending)}
     aria-pressed={app?.[0]===id} onClick={()=>choose(label)}>{label}</button>)}
  </div>}
  {isDeeplurk&&deeplurk?<div className="hearth-watch-receipt">
    <header><strong>Deeplurk</strong><span data-desktop-source={deeplurk.status}>{deeplurk.label}</span></header>
    <div className="hearth-settings-backend-buttons">
      <button type="button" data-connect-live onClick={()=>deeplurk.signal('connect')}>{deeplurk.live?(zh?'重连':'Reconnect'):(zh?'连接':'Connect')}</button>
      {deeplurk.live&&<button type="button" onClick={()=>deeplurk.signal('disconnect')}>{zh?'停止连接':'Disconnect'}</button>}
    </div>
  </div>:(!picker||app)&&<>
  <div className={picker?'hearth-settings-backend-buttons':'hearth-watch-find'}>
   {!picker&&<input type="search" data-monitor-input value={name} spellCheck={false} disabled={Boolean(pending)}
       aria-label={zh?'应用名':'App name'} placeholder={zh?'输入应用名':'Type an app name'}
       onChange={e=>choose(e.currentTarget.value)}
       onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void run(false);}}}/>}
   <button type="button" data-monitor-check disabled={Boolean(pending)} onClick={()=>void run(false)}>
    {pending==='check'?(zh?'正在查…':'Checking…'):(zh?(picker?'检查接入':'检查'):(picker?'Check integration':'Check'))}
   </button>
  </div>
  {app?.[0]!=='ollama'&&app?.[0]!=='dsh'&&<details className="hearth-watch-link">
   <summary>{zh?'附上原任务链接（选填）':'Add original task link (optional)'}</summary>
   <input type="url" data-monitor-url value={target} placeholder="https://…" disabled={Boolean(pending)}
      aria-label={zh?'原任务链接':'Original task link'} onChange={e=>setTarget(e.currentTarget.value)}/>
  </details>}
  <div className="hearth-watch-receipt" data-monitor-status={result?.status??(pending?'checking':'empty')} aria-live="polite">
   {done&&result&&app?<><header><strong>{app[1]}</strong><span>{labels[result.status][zh?0:1]}</span></header>
    {result.version&&<small>{result.version}</small>}
    {app[0]==='ollama'&&result.status==='ready'&&typeof result.loadedModels==='number'&&<p data-ollama-model-count>{(zh?'已加载模型：':'Loaded models: ')+result.loadedModels}</p>}
    <p>{app[0]==='ollama'&&result.status==='blocked'?(zh?'未连到本机 Ollama 服务（127.0.0.1:11434）。':'No verified local Ollama service at 127.0.0.1:11434.'):
    app[0]==='ollama'&&result.status==='partial'?(zh?'本机服务已响应，但暂时读不到加载数量。':'Local service responded, but the loaded model count is unavailable.'):
    result.status==='blocked'&&app[0]!=='kiro'?(zh?'当前没找到可用的监听入口。':'No supported listener was found.'):details[app[0]][zh?0:1]}</p>
    {result.status==='ready'&&result.launchable===true&&<button type="button" data-monitor-open
      disabled={Boolean(pending)} onClick={()=>void run(true)}>{pending==='launch'?(zh?'正在打开…':'Opening…'):(zh?'开一条新会话 ↗':'Open a new session ↗')}</button>}
   </>:<p>{pending?(zh?'本机核对中，不会发出模型请求。':'Checking locally; no model request is sent.'):(zh?'选一个应用，检查状态会写在这张小票上。':'Choose an app to see its status here.')}</p>}
   {notice&&<p data-monitor-notice>{notice}</p>}
  </div>
  </>}
 </div>;
}
