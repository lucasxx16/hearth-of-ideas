import {useRef,useState} from 'react';
import {useI18n} from '../i18n/I18nProvider';
import {backendSnapshot,connectBackend,selectBackend,selectModel,useBackend,type BackendId} from './backend-client';
import {FISH_LABEL,type FishApp} from './fish-connections';
import './ConnectApps.css';

export type AppConnection='opencode_resumed'|'opencode_open'|'opencode_choose'|'dsh_reused'|'dsh_started'|'dsh_port_busy'|'reused'|'started'|'choose_session'|'session_pending'|'needs_manual'|'unavailable';
export type ConnectSource={live:boolean;status:string;label:string;signal(action:'connect'|'disconnect'):void};
const VERIFIED_LOCAL_BACKENDS=['ollama'] as const satisfies readonly BackendId[];
const CONNECTABLE_APPS=['pi','claude-code','dsh','opencode-cli'] as const satisfies readonly FishApp[];
type Selection=typeof VERIFIED_LOCAL_BACKENDS[number]|typeof CONNECTABLE_APPS[number];
type Props={source?:ConnectSource;connectApp?:(app:FishApp)=>Promise<AppConnection>;openLocal?:()=>void};
const localBackend=(s:string):s is typeof VERIFIED_LOCAL_BACKENDS[number]=>(VERIFIED_LOCAL_BACKENDS as readonly string[]).includes(s);
export function ConnectApps({connectApp,openLocal}:Props){
 const {t,lang}=useI18n(),zh=lang.startsWith('zh');
 const state=useBackend();
 const [selected,setSelected]=useState<Selection|''>('');
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState<AppConnection|null>(null);
 const [attempted,setAttempted]=useState(false);
 const lock=useRef(false);
 const local=localBackend(selected), active=local&&state.backend===selected&&attempted;
 const statusText:Record<AppConnection,string>={
  opencode_resumed:zh?'已打开 Hearth 工作区里的 OpenCode 会话。':'Opened the existing OpenCode session in the Hearth workspace.',
  opencode_open:zh?'OpenCode 终端已经打开，未重复启动。':'An OpenCode terminal is already open; no duplicate was started.',
  opencode_choose:zh?'OpenCode 已打开。输入 /sessions 选择要继续的会话。':'OpenCode is open. Use /sessions to choose which conversation to continue.',
  dsh_reused:zh?'已打开 3080 上运行的 DSH。':'Opened the DSH already running on port 3080.',
  dsh_started:zh?'已在 3080 启动常用 DSH。未创建对话。':'Started your regular DSH on port 3080. No conversation was created.',
  dsh_port_busy:zh?'3080 端口被占用，无法确认是 DSH。未启动新实例。':'Port 3080 is busy and could not be verified as DSH. No new instance was started.',
  reused:zh?'已打开已有会话。':'Opened the existing conversation.',
  started:zh?'已请求打开新会话，没有发送消息。':'Requested a new conversation; no message was sent.',
  choose_session:zh?'有多个会话可继续。请回原应用选择要继续的对话。':'More than one conversation is open. Continue the one you want in the original app.',
  session_pending:zh?'正在等应用打开。现有会话不会重复启动。':'Waiting for the app to open. No duplicate session was started.',
  needs_manual:zh?'还不能安全打开此应用的对话。请在原应用中打开要连接的会话。':'Hearth cannot open this conversation automatically. Open it in the original app.',
  unavailable:zh?'暂时无法打开此应用。请确认它已安装且可以启动。':'This app could not be opened. Check that it is installed and can start.',
 };
 const onConnect=async()=>{
  if(!selected||lock.current||state.status==='connecting')return;
  lock.current=true;setBusy(true);setAttempted(true);setResult(null);
  try{
   if(localBackend(selected)){
    selectBackend(selected);
    await connectBackend();
    if(backendSnapshot().status==='connected')openLocal?.();
   }else if(connectApp)setResult(await connectApp(selected));
  }catch{setResult('unavailable');}
  finally{lock.current=false;setBusy(false);}
 };
 return <div className="connect-apps" data-connect-apps data-backend-status={active?state.status:'idle'}>
  <p className="archive-settings-note">{zh?'选一个应用，再点连接。能回原会话就回去，没有才打开新的。':'Pick an app, then Connect. Hearth returns to an existing conversation when it can, or opens a new one.'}</p>
  <div className="connect-apps-row">
   <label className="connect-apps-field"><span>{zh?'应用':'App'}</span>
    <select data-backend-select data-unified-app-select value={selected} disabled={busy}
      onChange={event=>{setSelected(event.currentTarget.value as Selection|'');setResult(null);setAttempted(false);}}>
     <option value="">{zh?'选择应用…':'Choose an app…'}</option>
     {VERIFIED_LOCAL_BACKENDS.map(id=><option key={id} value={id}>{t('connect.backend.'+id)}</option>)}
     {connectApp&&CONNECTABLE_APPS.map(app=><option key={app} value={app}>{FISH_LABEL[app]}</option>)}
    </select>
   </label>
   <button type="button" className="connect-apps-connect" data-backend-connect disabled={busy||!selected||state.status==='connecting'}
    onClick={()=>void onConnect()}>{busy?t('connect.connecting'):t('connect.connect')}</button>
  </div>
  {result&&<p className={result==='unavailable'||result==='dsh_port_busy'?'connect-apps-error':['reused','started','dsh_reused','dsh_started','opencode_resumed'].includes(result)?'connect-apps-status':'connect-apps-hint'} role={result==='unavailable'||result==='dsh_port_busy'?'alert':'status'} data-app-connect-result={result}>{statusText[result]}</p>}
  {active&&!!state.models.length&&<label className="connect-apps-field"><span>{t('connect.model')}</span>
   <select data-model-select value={state.model} disabled={busy} onChange={event=>selectModel(event.currentTarget.value)}>
    {state.models.map(model=><option key={model} value={model}>{model}</option>)}
   </select>
  </label>}
  {active&&state.status==='connected'&&state.connection&&<p className="connect-apps-status" data-connection-kind={state.connection} role="status">
   {t('connect.status.'+state.connection)}
  </p>}
  {active&&state.status==='error'&&state.error&&<p className="connect-apps-error" data-connect-error={state.error} role="alert">
   {t('connect.error.'+state.error)}
  </p>}
 </div>;
}
