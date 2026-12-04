import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { artifactKey } from '../engine/archive/archive-query';
import { canStageClaude } from '../engine/characters/review-attribution';
import type { ArchiveRecord, ConnectionMode, LiveState } from '../engine/types';
import { localTimeMs } from '../components/hud/format';
import { startChat, conversationKey, getConversation, resetConversation, useBackend, useGrokNotice, selectModel, type ChatHandle } from './backend-client';
import './HearthCharacters.css';

export type HearthCharacter = 'fox'|'penguin'|'claude'|'grok';
type Props = { character:HearthCharacter; close():void; records:readonly ArchiveRecord[];
 connection:{mode:ConnectionMode|null;status:LiveState['status']}; reconnect?():void; viewSky?():void; openRecord?(eventId:string):void; openConnect?():void };

export function CharacterMark({character}: {character:HearthCharacter}) {
 const d={
  fox:'M3 10 4 4l5 4h6l5-4 1 6-1 5-8 5-8-5ZM8 13h1m6 0h1m-5 3h2',
  penguin:'M7 8a5 5 0 0 1 10 0l2 9-3 3h-2l-2-2-2 2H8l-3-3 2-9Zm3 3h4l-2 2-2-2Z',
  claude:'M12 7c-2.5-2.2-5.3-2.7-9-2v12c3.7-.7 6.5-.2 9 2 2.5-2.2 5.3-2.7 9-2V5c-3.7-.7-6.5-.2-9 2Zm0 0v12m-6-9 3 1m6 0 3-1',
  grok:'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Zm6 2v4m-2-2h4',
 }[character];
 return <svg className="hearth-character-mark" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>;
}

function safeUrl(raw?:string) {
 if(!raw||raw.length>4096)return null;
 try{const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
}

export function reviewTray(records:readonly ArchiveRecord[]): ArchiveRecord[] {
 const latest=new Map<string,ArchiveRecord>();
 for(const r of records){
  if(!r.event.artifact||r.dataSource==='test'||r.origin==='pytorch')continue;
  if(!r.event.type.startsWith('review.')&&r.event.type!=='research.completed')continue;
  const key=r.dataSource+':'+artifactKey(r.event.artifact);
  if((latest.get(key)?.seq??-1)<r.seq)latest.set(key,r);
 }
 return Array.from(latest.values()).filter(r=>['pending','revision_requested','blocked'].includes(r.event.artifact!.verdict))
  .sort((a,b)=>b.seq-a.seq);
}

export function claudeNotes(records:readonly ArchiveRecord[]): ArchiveRecord[] {
 const latest=new Map<string,ArchiveRecord>();
 for(const r of records){
  if(!r.event.artifact||r.dataSource==='test'||r.event.type==='review.started'||!canStageClaude(r,records))continue;
  const key=r.dataSource+':'+artifactKey(r.event.artifact);
  if((latest.get(key)?.seq??-1)<r.seq)latest.set(key,r);
 }
 return Array.from(latest.values()).sort((a,b)=>b.seq-a.seq);
}

function ReviewRow({record,openRecord,attributed=false}:{record:ArchiveRecord;openRecord?:Props['openRecord'];attributed?:boolean}) {
 const {lang,t}=useI18n(),zh=lang.startsWith('zh');
 const a=record.event.artifact!;
 const u=safeUrl(a.source_url),proof=record.event.review_provenance;
 return <details className="character-review-row" data-character-review={record.event.event_id}>
  <summary><span>{a.title|| (zh?'未命名成果':'Untitled result')}</span><span className="character-record-badge">{record.dataSource.toUpperCase()}</span></summary>
  <p className="character-muted">{t('verdict.'+a.verdict)} · {localTimeMs(record.receivedAt,lang)}</p>
  {attributed&&proof&&<p data-claude-attribution className="character-muted">{proof.model} · {zh?'审稿轮次':'Attempt'} <code>{proof.attempt_id}</code></p>}
  {a.verdict_reason&&<p>{a.verdict_reason}</p>}
  {a.summary&&<p>{a.summary}</p>}
  <div className="character-record-links">
   {openRecord&&<button type="button" onClick={()=>openRecord(record.event.event_id)}>{zh?'档案证据':'Archive evidence'}</button>}
   {u&&<a href={u} target="_blank" rel="noopener noreferrer">{zh?'原始链接 ↗':'Original link ↗'}</a>}
  </div>
 </details>;
}

function GrokAsk({viewSky,openConnect}:{viewSky?:()=>void;openConnect?:()=>void}){
 const {t}=useI18n();
 const backend=useBackend();
 const notice=useGrokNotice();
 const noticeError=notice?.kind==='error'?notice:null;
 const [prompt,setPrompt]=useState('');
 const key=conversationKey(backend.backend,backend.model);
 const currentKey=useRef(key);
 const [answer,setAnswer]=useState(()=>getConversation(key).at(-1)?.assistant??'');
 const [phase,setPhase]=useState<'idle'|'waiting'|'streaming'|'done'>('idle');
 const [errorCode,setErrorCode]=useState<string|null>(null);
 const [note,setNote]=useState('');
 const [megaphone,setMegaphone]=useState(false);
 const active=useRef<ChatHandle|null>(null);
 useEffect(()=>()=>{active.current?.cancel();active.current=null;},[]);
 useEffect(()=>{
  if(currentKey.current===key)return;
  currentKey.current=key;active.current?.cancel();active.current=null;
  setAnswer(getConversation(key).at(-1)?.assistant??'');setPrompt('');setPhase('idle');setErrorCode(null);setNote('');setMegaphone(false);
 },[key]);
 const connected=backend.status==='connected'&&!!backend.model;
 const ask=()=>{
  const text=prompt.trim();
  if(!text||!connected)return;
  active.current?.cancel();
  setAnswer('');setErrorCode(null);setNote('');setMegaphone(false);setPhase('waiting');
  const handle=startChat(text,partial=>{
   if(currentKey.current!==key)return;
   setAnswer(partial);
   setPhase('streaming');
   setMegaphone(true);
  });
  active.current=handle;
  handle.done.then(result=>{
   if(active.current!==handle)return;
   active.current=null;setPhase('done');
   if(result.reason==='length')setNote(t('grok.length'));
  }).catch((error:unknown)=>{
   if(active.current!==handle)return;
   active.current=null;
   const code=error instanceof Error?error.message:'unknown';
   if(code==='cancelled'){setPhase('idle');setNote(t('grok.cancelled'));}
   else{setPhase('idle');setErrorCode(code);}
  });
 };
 return <div className="character-grok-ask" data-grok-ask data-grok-megaphone={megaphone?'yes':'no'}>
  <p className="character-muted">{t('grok.intro')}</p>
  {!connected?<div className="character-callout" data-grok-no-connection>
    {noticeError?<div className="character-grok-error-detail" data-grok-error-detail={noticeError.code}>
      <strong>{t('grok.notice.errorTitle')}</strong>
      <p>{t(`connect.error.${noticeError.code}`)}</p>
      <p className="character-muted">{t('grok.notice.errorCode',{code:noticeError.code})}</p>
      {openConnect&&<button type="button" className="character-action" data-grok-error-picker onClick={openConnect}>{t('grok.backToPicker')}</button>}
     </div>:<>
      <p>{t('grok.noConnection')}</p>
      {openConnect&&<button type="button" className="character-action" data-grok-connect onClick={openConnect}>{t('connect.apps')}</button>}
     </>}
  </div>:<>
   <p className="character-grok-model" data-grok-model>{t('grok.model',{backend:t(`connect.backend.${backend.backend}`),model:backend.model})}</p>
   <label className="character-grok-model-select"><span>{t('connect.model')}</span>
    <select data-grok-model-select value={backend.model} onChange={event=>selectModel(event.currentTarget.value)}>
     {backend.models.map(model=><option key={model} value={model}>{model}</option>)}
    </select>
   </label>
   <label className="character-grok-prompt"><span>{t('grok.promptLabel')}</span>
    <textarea data-grok-prompt rows={3} maxLength={8000} value={prompt} placeholder={t('grok.placeholder')}
     onChange={event=>setPrompt(event.currentTarget.value)}/>
   </label>
   <div className="character-grok-buttons">
    {!!getConversation(key).length&&<button type="button" className="character-action" data-grok-new
      disabled={phase==='waiting'||phase==='streaming'}
      onClick={()=>{resetConversation(key);setAnswer('');setPrompt('');setPhase('idle');setNote('');setErrorCode(null);setMegaphone(false);}}>
     {t('grok.newConversation')}
    </button>}
    <button type="button" className="character-action" data-grok-send disabled={!prompt.trim()||phase==='waiting'||phase==='streaming'} onClick={ask}>{t('grok.send')}</button>
    {(phase==='waiting'||phase==='streaming')&&<button type="button" className="character-action" data-grok-stop onClick={()=>active.current?.cancel()}>{t('grok.stop')}</button>}
   </div>
   {megaphone&&<div className="character-megaphone" data-grok-megaphone-state>
    <CharacterMark character="grok"/><span>{t('grok.megaphone')}</span><small>{t('grok.staticPose')}</small>
   </div>}
   {phase==='waiting'&&<p className="character-muted" role="status">{t('grok.waiting')}</p>}
   <div className="character-grok-answer" data-grok-answer aria-live="polite">
    <strong>{t('grok.answer')}</strong>
    <p>{answer||t('grok.empty')}</p>
   </div>
   {phase==='done'&&!errorCode&&<p className="character-muted" role="status">{t('grok.done')}</p>}
   {note&&<p className="character-muted" role="status">{note}</p>}
   {errorCode&&<p className="character-grok-error" data-grok-error={errorCode} role="alert">{t(`connect.error.${errorCode}`)}</p>}
  </>}
  <div className="character-callout character-night">
   <CharacterMark character="grok"/>
   <p>{t('grok.lookOutside')}</p>
   {viewSky&&<button type="button" className="character-action" data-grok-view-sky onClick={viewSky}>{t('grok.lookOutside')}</button>}
  </div>
 </div>;
}

export function CharacterCard({character,close,records,connection,reconnect,viewSky,openRecord,openConnect}:Props){
 const {lang,t}=useI18n(),zh=lang.startsWith('zh');
 const reviews=useMemo(()=>character==='penguin'?reviewTray(records):character==='claude'?claudeNotes(records):[],[character,records]);
 const lastLive=useMemo(()=>character==='fox'?records.reduce<ArchiveRecord|undefined>((a,b)=>b.dataSource==='live'&&!!b.event.artifact&&(!a||b.receivedAt>a.receivedAt)?b:a,undefined):undefined,[character,records]);
 const down=connection.mode==='LIVE'&&connection.status==='disconnected';
 const title=({
  fox:zh?'小z狐 · 守炉':'Z-Fox · Hearth watch',
  penguin:zh?'企鹅 · 审稿托盘':'Penguin · Review tray',
  claude:zh?'Claude · 审稿批注':'Claude · Review notes',
  grok:t('grok.title'),
 })[character];
 const status=connection.mode==='LIVE'?(connection.status==='connected'?(zh?'已连接':'Connected')
  :connection.status==='connecting'?(zh?'正在连接':'Connecting')
  :down?(zh?'已断线 · 正在重试':'Disconnected · retrying'):(zh?'未启用':'Off'))
  :connection.mode==='REPLAY'?(zh?'历史回放':'Historical replay')
  :connection.mode==='TEST'?(zh?'测试模式':'Test mode'):(zh?'未连接资料源':'No research source');
 return <section className="archive-leaf hearth-character-card" data-hearth-character={character} aria-labelledby="hearth-character-title">
  <header className="archive-leaf-head hearth-character-head">
   <div><p className="archive-leaf-kicker"><CharacterMark character={character}/>{zh?'主厅 · 小屋伙伴':'HEARTH · COMPANIONS'}</p><h1 id="hearth-character-title">{title}</h1></div>
   <button type="button" onClick={close} className="archive-leaf-close" aria-label={zh?'关闭':'Close'}>×</button>
  </header>
  <div className="hearth-character-scroll">
   {character==='fox'&&<>
    <div className="character-callout" data-fox-connection={connection.mode??'idle'} data-fox-status={connection.status}>
     <strong>{status}</strong><p>{connection.mode==='LIVE'?(zh?'实时研究连接':'Live research connection'):
      (zh?'没有实时连接，不是故障。':'Live monitoring is not active. This is not an outage.')}</p>
    </div>
    <p className="character-muted">{lastLive?(zh?'最近实时入档：':'Last live archive entry: ')+localTimeMs(lastLive.receivedAt,lang)
      :(zh?'尚未收到实时研究成果。':'No live research result received yet.')}</p>
    {down&&reconnect&&<button type="button" className="character-action" data-fox-reconnect onClick={reconnect}>{zh?'手动重连':'Reconnect now'}</button>}
   </>}
   {character==='penguin'&&<>
    <p className="character-muted">{zh?'待审、退修和受阻成果。状态取自档案。':'Pending, returned and blocked items from the archive.'}</p>
    {!!reviews.length?<p className="character-review-count">{zh?`共 ${reviews.length} 项`:`${reviews.length} items`}</p>:
     <p className="character-callout">{zh?'托盘现在是空的。':'The tray is empty.'}</p>}
   </>}
   {character==='claude'&&<>
    <p className="character-muted">{zh?'这里只列出有明确模型与审稿轮次来源的 Claude 批注。':'Only reviews with matching Claude model and attempt provenance appear here.'}</p>
    {!reviews.length&&<p className="character-callout">{zh?'当前没有可确认归属的 Claude 批注。':'No attributable Claude review notes are available yet.'}</p>}
   </>}
   {reviews.slice(0,30).map(r=><ReviewRow key={r.event.event_id} record={r} openRecord={openRecord} attributed={character==='claude'}/>)}
   {reviews.length>30&&<p className="character-muted">{zh?'仅展示最近 30 条；其余可在档案室查看。':'Showing the last 30; the archive has the rest.'}</p>}
   {character==='grok'&&<GrokAsk viewSky={viewSky} openConnect={openConnect}/>}
  </div>
 </section>;
}
