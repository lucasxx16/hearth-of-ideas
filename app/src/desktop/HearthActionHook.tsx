import {useRef,useState} from 'react';
import {useI18n} from '../i18n/I18nProvider';
import {HearthMonitorPage,type MonitorProbe} from './HearthMonitorPage';
import './HearthActionHook.css';

export type HearthAction = {
 id:string; title:string; app?:string|null; detail?:string|null; url:string; expires_at?:number|null; returnable?:boolean; kind?:'question'|'approval'|'error'|null;
};
export const actionKindLabel=(kind:HearthAction['kind'],zh:boolean)=>kind==='error'?(zh?'任务出错':'Task error'):kind==='question'?(zh?'Agent 在提问':'Agent question'):kind==='approval'?(zh?'等待审批':'Approval requested'):null;
type Props = {
 items:readonly HearthAction[];
 parked:readonly string[];
 onOpen:(id:string)=>Promise<boolean>;
 onPark:(id:string)=>void;
 onRestore:(id:string)=>void;
 close:()=>void;
 onMonitor?:MonitorProbe;
};

export function HookMark({className}:{className?:string}={}){
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
   strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M12 5v9a4.5 4.5 0 1 1-9 0m9-1h6l2 3v5H9v-3"/>
  <circle cx="12" cy="3.5" r="1.5"/><path d="M15 17.5h3"/>
 </svg>;
}

export function HearthActionHook({items,parked,onOpen,onPark,onRestore,close,onMonitor}:Props){
 const {lang}=useI18n(), zh=lang.startsWith('zh');
 const parkedIds=new Set(parked);
 const active=items.filter(item=>!parkedIds.has(item.id));
 const later=items.filter(item=>parkedIds.has(item.id));
 const busy=useRef(false);
 const [page,setPage]=useState<'actions'|'watch'>('actions');
 const [opening,setOpening]=useState<string|null>(null);
 const [feedback,setFeedback]=useState<{id:string;ok:boolean}|null>(null);
 const open=async(id:string)=>{
  if(busy.current)return;
  busy.current=true;setOpening(id);setFeedback(null);
  let ok=false;
  try{ok=await onOpen(id);}catch{/* Show a small inline error, never imply approval. */}
  finally{busy.current=false;setOpening(null);setFeedback({id,ok});}
 };
 const row=(item:HearthAction,isParked:boolean)=><li key={item.id} className="hearth-hook-row" data-action-row={item.id} data-action-parked={isParked?'yes':'no'}>
   <h3>{item.title}</h3>
   {item.kind&&<small data-action-kind={item.kind}>{actionKindLabel(item.kind,zh)}</small>}
   {item.detail&&<p>{item.detail}</p>}
   <div className="hearth-hook-buttons">
    {item.url?<button type="button" data-action-open={item.id} disabled={opening!==null} onClick={()=>void open(item.id)}>
     {opening===item.id?(zh?'正在打开…':'Opening…'):(zh?'打开原窗口 ↗':'Open original ↗')}
    </button>:<span className="hearth-hook-feedback" data-action-manual>{zh?'请回原应用处理':'Return to the original app'}</span>}
    {isParked?<button type="button" data-action-restore={item.id} onClick={()=>{setFeedback(null);onRestore(item.id);}}>{zh?'移回待处理':'Restore'}</button>
     :<button type="button" data-action-park={item.id} onClick={()=>{setFeedback(null);onPark(item.id);}}>{zh?'稍后':'Later'}</button>}
   </div>
   {feedback?.id===item.id&&<p className="hearth-hook-feedback" data-action-open-status={feedback.ok?'opened':'failed'} role="status">
     {feedback.ok?(zh?'已打开。请在原处处理。':'Opened. Take any action in the original page.'):(zh?'没能打开，事项仍保留在这里。':'Could not open it. The item is still here.')}
   </p>}
  </li>;
 return <section className="archive-leaf hearth-action-hook" data-hearth-action-hook aria-labelledby="hearth-action-title">
  <header className="archive-leaf-head hearth-hook-head">
   <div>
    <p className="archive-leaf-kicker"><HookMark/>{zh?'主厅 · 等你处理':'HEARTH · NEEDS YOU'}</p>
    <h1 id="hearth-action-title">{zh?'炉边待办钩':'Hearth action hook'}</h1>
   </div>
   <button type="button" className="archive-leaf-close" aria-label={zh?'关闭待办':'Close action hook'} onClick={close}>×</button>
  </header>
  {onMonitor&&<nav className="hearth-hook-tabs" aria-label={zh?'炉边页签':'Hearth pages'}>
   <button type="button" data-action-tab aria-pressed={page==='actions'} onClick={()=>setPage('actions')}>
    <HookMark/>{zh?'待办札':'Notes'}{active.length>0&&<small>{active.length}</small>}
   </button>
   <button type="button" data-launch-monitor aria-pressed={page==='watch'} onClick={()=>setPage('watch')}>
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="8.5" cy="8.5" r="4.5"/><path d="m12 12 4 4"/></svg>
    {zh?'巡查簿':'Watchbook'}
   </button>
  </nav>}
  <div className="hearth-hook-scroll" hidden={page!=='actions'}>
   {!items.length?<div className="hearth-hook-empty hearth-hook-empty-seal" data-action-empty><HookMark/>
   <strong>{zh?'炉边无事':'All quiet by the hearth'}</strong>
   <span>{zh?'有需要你亲手处理的事，小肥鱼会送来。':'The courier will bring anything that needs your hand.'}</span>
   </div>:<>
    <section className="hearth-hook-group" aria-labelledby="hearth-hook-active-title" data-action-active>
     <h2 id="hearth-hook-active-title"><span aria-hidden="true">!</span>{zh?'待处理':'Needs you'} <small>{active.length}</small></h2>
     {active.length?<ul>{active.map(item=>row(item,false))}</ul>:<p className="hearth-hook-empty">{zh?'没有新的事项。':'No active items.'}</p>}
    </section>
    {!!later.length&&<section className="hearth-hook-group" aria-labelledby="hearth-hook-later-title" data-action-later>
     <h2 id="hearth-hook-later-title"><HookMark/>{zh?'挂到稍后':'Saved for later'} <small>{later.length}</small></h2>
     <ul>{later.map(item=>row(item,true))}</ul>
    </section>}
   </>}
  </div>
  {onMonitor&&<div className="hearth-hook-scroll hearth-hook-watch-scroll" hidden={page!=='watch'}>
   <HearthMonitorPage zh={zh} probe={onMonitor}/>
  </div>}
 </section>;
}
