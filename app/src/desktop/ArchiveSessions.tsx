import {useRef,useState} from 'react';
import {useI18n} from '../i18n/I18nProvider';
import type {ArchiveRecord} from '../engine/types';
import {localTime} from '../components/hud/format';
import type {useHearthActions} from './hearth-actions';
import './ArchiveSessions.css';
import {actionKindLabel,type HearthAction} from './HearthActionHook';
import {useTaskArchive} from './task-archive-client';
import {TaskTrail} from './TaskTrail';
import { fishApp,type FishApp } from './fish-connections';

type Props={
 page:'sessions'|'undo';
 source?:FishApp;
 records:readonly ArchiveRecord[];
 hook:ReturnType<typeof useHearthActions>;
 onOpen:(id:string)=>Promise<boolean>;
};
export function ArchiveSessions({page,source,records,hook,onOpen}:Props){
 const {lang,t}=useI18n(),zh=lang.startsWith('zh');
 const [busy,setBusy]=useState<string|null>(null), lock=useRef(false);
 const [feedback,setFeedback]=useState('');
 const {archive,tasks,refresh}=useTaskArchive(records);
 const actionTitle=(item:HearthAction)=>item.title.trim()||'Hearth action';
 const actionRun=(id:string)=>`action-${id}`;
 const recordReminder=(item:HearthAction,active:boolean)=>{
  try{
   const id=archive.ensureLocal('hearth',actionRun(item.id),actionTitle(item));
   if(active){
    const view=archive.view(id);
    if(view.undo)archive.undo(id,view.revision,view.undo.seq);
    else archive.setReminder(id,true);
   }else archive.setReminder(id,false);
   refresh();
  }catch{/* Reminder behavior stays available even if local history is unwritable. */}
 };
 const shown=hook.items.filter(i=>(!source||fishApp(i.app)===source)&&hook.parked.includes(i.id)===(page==='undo'));
 const piHistory=!source||source==='pi'?hook.history:[];
 const history=records.filter(r=>!source||(source==='pytorch'&&r.origin==='pytorch')||(source==='deeplurk'&&r.dataSource==='live')).filter(r=>r.event.type.startsWith('research.')||r.event.type==='system.disconnected').slice(-60).reverse();
 const open=async(id:string)=>{
  if(lock.current)return;
  lock.current=true;setBusy(id);setFeedback('');
  try{
   setFeedback(await onOpen(id)?(zh?'已打开原任务。':'Original task opened.'):(zh?'原窗口已关闭或无法切换，请回原应用核对。':'The original window is closed or could not be focused. Check the original app.'));
  }catch{setFeedback(zh?'请回原应用处理。':'Return to the original app.');}
  finally{lock.current=false;setBusy(null);}
 };
 return <div className="archive-sessions" data-archive-sessions={page}>
  {page==='undo'?<>
   <p className="archive-session-note">{zh?'只撤销炉内的「稍后提醒」。不会回滚外部应用或删改会话。':'Undo only restores a Hearth reminder. It never rolls back an external app or edits its sessions.'}</p>
   {!shown.length&&<p className="archive-session-note">{zh?'没有可撤销的炉内操作。':'No Hearth actions to undo.'}</p>}
  </>:<>
    <p className="archive-session-note">{zh?'这里是本炉收到的会话事件与待回应事项，不是应用里的完整聊天。':'Session events and requests received by Hearth, not full chat transcripts.'}</p>
    <h2>{zh?'待回应':'Needs a response'}</h2>
    {!shown.length&&<p className="archive-session-note">{zh?'暂时没有待回应事项。':'Nothing is waiting for you.'}</p>}
  </>}
  {!!shown.length&&<ul className="archive-session-list">{shown.map(i=><li key={i.id} data-archive-action={i.id}>
    <strong>{i.title}</strong>{i.app&&<small>{i.app}</small>}{i.kind&&<small data-action-kind={i.kind}>{actionKindLabel(i.kind,zh)}</small>}
    {i.detail&&<p>{i.detail}</p>}
    <div className="archive-session-actions">
     {page==='undo'?<button type="button" data-archive-undo={i.id} onClick={()=>{recordReminder(i,true);hook.restore(i.id);setFeedback(t('archive.task.reminderUndone'));}}>{zh?'撤销稍后':'Undo later'}</button>:<>
      {(i.url||i.returnable)?<button type="button" data-archive-open={i.id} disabled={busy!==null} onClick={()=>void open(i.id)}>{busy===i.id?(zh?'正在打开…':'Opening…'):i.returnable?(zh?'回到 Pi 会话 ↗':'Return to Pi ↗'):(zh?'打开原任务 ↗':'Open original ↗')}</button>:<small>{zh?'回原应用处理':'Return to the original app'}</small>}
      <button type="button" data-archive-park={i.id} onClick={()=>{recordReminder(i,false);hook.park(i.id);setFeedback(t('archive.task.reminded'));}}>{zh?'稍后提醒':'Remind me later'}</button>
     </>}
    </div>
   </li>)}</ul>}
  {feedback&&<p role="status" className="archive-session-note">{feedback}</p>}
  {page==='sessions'&&<><h2>{zh?'近期会话事件':'Recent session events'}</h2>
  {!history.length&&!piHistory.length?<p className="archive-session-note">{zh?'还没有收到会话事件。':'No session events received yet.'}</p>:<ol className="archive-session-list">
   {piHistory.map(i=><li key={i.id} data-pi-history={i.state}><header><strong>Pi</strong>
    <small>{localTime(new Date(i.updated_at).toISOString(),lang)}</small></header>
    <p>{({answered:zh?'已回答':'Answered',cancelled:zh?'已取消':'Cancelled',timed_out:zh?'等候超时，未收到回答':'Timed out without an answer',disconnected:zh?'失去连接，未确认完成':'Connection lost; completion unconfirmed',
    task_started:zh?'任务进行中':'Task running',task_completed:zh?'任务已完成':'Task completed',
    task_failed:zh?'任务失败':'Task failed',task_cancelled:zh?'任务已取消':'Task cancelled',
    task_unconfirmed:zh?'任务结果未确认':'Task outcome unconfirmed'})[i.state]}</p>
   </li>)}
   {history.map(r=><li key={r.event.event_id}><header>
    <strong>{r.origin==='pytorch'?'PyTorch':r.origin==='deeplurk'||r.dataSource==='live'?'Deeplurk':r.dataSource.toUpperCase()}</strong>
    <small>{localTime(new Date(r.receivedAt).toISOString(),lang)}</small>
   </header><p>{r.event.message||r.event.type}</p></li>)}
  </ol>}</>}
  {!source&&<TaskTrail archive={archive} tasks={tasks} refresh={refresh}/>}
 </div>;
}

