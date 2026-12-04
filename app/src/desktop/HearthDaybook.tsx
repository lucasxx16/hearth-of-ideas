import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import './HearthDaybook.css';

export type HearthResult = { id: string; title: string; summary?: string; url?: string; origin?:'pytorch'|'deeplurk' };
type Page = { day: string; rounds: number; note: string };
type Props = Page & { close(): void; today: readonly HearthResult[]; delivery: readonly HearthResult[]; onSave(value: string): boolean; history?: readonly Page[] };

export function JournalMark({className}: {className?: string} = {}) {
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v15.5H6a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2ZM4 17.5h15M8 4v13M11 8h5m-5 3h5m-5 3h3"/>
 </svg>;
}

function safeUrl(raw?: string) {
 if (!raw || raw.length>4096) return null;
 try {const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null;} catch {return null;}
}

function Results({rows,zh}: {rows:readonly HearthResult[];zh:boolean}) {
 return <ul className="hearth-day-results">{rows.map(row=>{
  const url=safeUrl(row.url);
  return <li key={row.id} data-daybook-result={row.id}><details>
   <summary>{row.origin&&<small data-result-origin={row.origin}>{row.origin==='pytorch'?'PyTorch':'Deeplurk'}</small>} {row.title||(zh?'未命名成果':'Untitled result')}</summary>
   {row.summary&&<p className="hearth-result-summary">{row.summary}</p>}
   {url?<a href={url} target="_blank" rel="noopener noreferrer">{zh?'打开原始链接 ↗':'Open original link ↗'}</a>
      : row.origin==='pytorch'?null:<p className="hearth-day-muted">{zh?'没有可打开的原始链接。':'No original link available.'}</p>}
  </details></li>;
 })}</ul>;
}

function dateText(day:string,zh:boolean) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
 const d=new Date(day+'T12:00:00Z');
 return Number.isFinite(+d)?new Intl.DateTimeFormat(zh?'zh-CN':'en',{dateStyle:'long',timeZone:'UTC'}).format(d):day;
}

function DayLeaf({close,day,rounds,today,delivery,note,onSave,history=[]}:Props) {
 const {lang}=useI18n(),zh=lang.startsWith('zh');
 const [draft,setDraft]=useState<string|null>(null);
 const [saved,setSaved]=useState<string|null>(null);
 const [feedback,setFeedback]=useState<'saved'|'error'|'confirm'|null>(null);
 const baseline=saved??note,value=draft??baseline,dirty=value!==baseline;
 const last=history.find(p=>p.day<day&&p.note.trim());
 const prior=history.filter(p=>p.day<day);
 const leave=()=>dirty?setFeedback('confirm'):close();
 const save=()=>{
  if(!dirty)return;
  let ok=false;
  try {ok=onSave(value);} catch { /* show an inline error without clearing the draft */ }
  if(ok){setSaved(value);setDraft(null);}
  setFeedback(ok?'saved':'error');
 };
 const status=feedback==='confirm'?(zh?'这页有没保存的笔记。':'There is an unsaved note.')
   :feedback==='saved'?(zh?'已保存':'Saved')
   :feedback==='error'?(zh?'没能保存，草稿仍在。':'Could not save; draft retained.')
   :dirty?(zh?'未保存':'Unsaved'):'';
 return <section className="archive-leaf hearth-daybook" data-hearth-daybook aria-labelledby="hearth-daybook-title"
  onKeyDown={e=>{if(e.key==='Escape'&&dirty){e.preventDefault();e.stopPropagation();leave();}}}>
  <header className="archive-leaf-head hearth-day-head">
   <div><p className="archive-leaf-kicker"><JournalMark/>{zh?'主厅 · 今日留痕':'HEARTH · DAILY RECORD'}</p>
    <h1 id="hearth-daybook-title">{zh?'炉边日簿':'Hearth daybook'}</h1></div>
   <button type="button" className="archive-leaf-close" aria-label={zh?'关闭日簿':'Close daybook'} onClick={leave}>×</button>
  </header>
  <div className="hearth-day-scroll">
   <time className="hearth-day-date" dateTime={day}>{dateText(day,zh)}</time>
   <div className="hearth-day-totals" aria-label={zh?'今日统计':'Today totals'}>
    <div><strong data-daybook-rounds>{rounds}</strong><span>{zh?'轮专注完成':'Focus rounds completed'}</span></div>
    <div><strong data-daybook-today-count>{today.length}</strong><span>{zh?'条新成果入档':'New results archived'}</span></div>
   </div>
   {!!delivery.length&&<section className="hearth-day-packet" data-focus-delivery aria-labelledby="hearth-day-packet-title">
    <h2 id="hearth-day-packet-title">{zh?'休息时送来的卷轴':'Scroll delivered at the break'}</h2>
    <p className="hearth-day-muted">{zh?'上一轮专注期间收到的新成果。':'New results from the last delivery.'}</p>
    <Results rows={delivery} zh={zh}/>
   </section>}
   <section className="hearth-day-section">
    <h2><label htmlFor="hearth-day-note">{zh?'明天从这里接着做':'Pick up here tomorrow'}</label></h2>
    <textarea id="hearth-day-note" data-daybook-note value={value} maxLength={500} rows={2}
     placeholder={zh?'留一句给明天的自己…':'Leave a line for tomorrow…'}
     onChange={e=>{setDraft(e.currentTarget.value);setFeedback(null);}}
     onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save();}}}/>
    <div className="hearth-day-note-actions">
     <button type="button" data-daybook-save disabled={!dirty} onClick={save}>{zh?'保存笔记':'Save note'}</button>
     <span role="status">{status}</span>
     {feedback==='confirm'&&<button type="button" onClick={()=>{setDraft(null);setFeedback(null);close();}}>{zh?'不保存并关闭':'Discard and close'}</button>}
    </div>
    {last&&<details className="hearth-day-old"><summary>{zh?'上次留给自己的话':'Your last note to yourself'}</summary>
     <time dateTime={last.day}>{dateText(last.day,zh)}</time><p>{last.note}</p></details>}
   </section>
   <section className="hearth-day-section" data-daybook-results>
    <h2>{zh?'今日入档':'Archived today'}</h2>
    {today.length?<Results rows={today} zh={zh}/>:<p className="hearth-day-muted">{zh?'今天还没有新成果。':'No new results today.'}</p>}
   </section>
   {!!prior.length&&<details className="hearth-day-old hearth-day-section" data-daybook-history>
    <summary>{zh?'往日记页':'Previous pages'}</summary>
    <ol>{prior.map(p=><li key={p.day}><time dateTime={p.day}>{dateText(p.day,zh)}</time>
     <span>{zh?` · ${p.rounds} 轮专注`:` · ${p.rounds} focus ${p.rounds===1?'round':'rounds'}`}</span>{p.note&&<p>{p.note}</p>}</li>)}</ol>
   </details>}
  </div>
 </section>;
}

export function HearthDaybook(props:Props) {return <DayLeaf key={props.day} {...props}/>;}
