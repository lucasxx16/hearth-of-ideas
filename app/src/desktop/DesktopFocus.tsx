import { DURATION_MS, formatMmSs, remainingSeconds } from '../engine/pomodoro';
import type { PomodoroMode, PomodoroState } from '../engine/types';
import { useI18n } from '../i18n/I18nProvider';
import { useNow } from '../react/engine-context';
import './DesktopFocus.css';

export type FocusView = { timer: PomodoroState; quiet: boolean; buffered: number };
const modes = ['focus','short_break','long_break','idle'] as const;

export function FocusClock({view,compact=false}: {view:FocusView; compact?:boolean}) {
 const {t,lang}=useI18n();
 const now=useNow(250);
 // A newly received phase can be ahead of the display clock's last 250 ms sample.
 const raw=remainingSeconds(view.timer,now);
 const secs=view.timer.mode==='idle'||raw===null?null:Math.min(raw,DURATION_MS[view.timer.mode]/1000);
 const phase=t(`pomo.current.${view.timer.mode}`);
 return <div className={compact?'hearth-focus-clock hearth-focus-compact':'hearth-focus-clock'}
  data-focus-clock={compact?'wall':'panel'} data-pomodoro-mode={view.timer.mode}>
  <span aria-live={compact?'off':'polite'}>{phase}</span>
  <time aria-label={lang.startsWith('zh')?'剩余时间':'Remaining time'}>{secs===null?'--:--':formatMmSs(secs)}</time>
 </div>;
}

export function Hourglass(){
 return <svg className="hearth-focus-sigil" viewBox="0 0 20 20" aria-hidden="true">
  <path d="M5 3h10M5 17h10M6 3v3c0 2 4 4 4 4s4-2 4-4V3M6 17v-3c0-2 4-4 4-4s4 2 4 4v3M8 15h4"/>
 </svg>;
}

export function DesktopFocus({view,setMode,setQuiet,close}: {view:FocusView|null;setMode(mode:PomodoroMode):void;setQuiet(on:boolean):void;close():void}){
 const {t,lang}=useI18n(),zh=lang.startsWith('zh');
 return <section className="archive-leaf hearth-focus" data-desktop-pomodoro aria-labelledby="hearth-focus-title">
  <header className="archive-leaf-head hearth-focus-heading">
   <div>
    <p className="archive-leaf-kicker">{zh?'主厅 · 专注':'HEARTH · FOCUS'}</p>
    <h1 id="hearth-focus-title">{zh?'番茄钟':'Pomodoro'}</h1>
   </div>
   <button type="button" className="archive-leaf-close" aria-label={zh?'关闭番茄钟':'Close Pomodoro'} onClick={close}>×</button>
  </header>
  {view ? <>
   <FocusClock view={view}/>
   <div role="group" aria-label={zh?'计时模式':'Timer mode'} className="hearth-focus-modes">
    {modes.map(mode=><button key={mode} type="button" data-focus-mode={mode} aria-pressed={view.timer.mode===mode}
     onClick={()=>setMode(mode)}>{mode==='idle'?(zh?'停止':'Stop'):t(`pomo.mode.${mode}`)}</button>)}
   </div>
   <button type="button" className="hearth-focus-quiet" role="switch" data-focus-quiet
    aria-checked={view.quiet} onClick={()=>setQuiet(!view.quiet)}>
    <span className="hearth-focus-track" aria-hidden="true"/><span>{t('pomo.quiet')}</span>
   </button>
   {view.buffered>0&&<p className="archive-settings-note" data-focus-buffered={view.buffered}>{t('pomo.buffered',{n:view.buffered})}</p>}
  </> : <p className="archive-settings-note" role="status">{zh?'等待主厅连接…':'Waiting for the hearth…'}</p>}
 </section>;
}
