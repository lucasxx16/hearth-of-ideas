import {useI18n} from '../i18n/I18nProvider';
import {useGrokNotice,type GrokNotice} from './backend-client';
import './GrokNotice.css';

export function grokNoticeLabel(notice:GrokNotice,t:(key:string)=>string,base:string):string{
 if(!notice||notice.kind==='ready')return base;
 if(notice.kind==='error')return base+' — '+t('grok.notice.errorTitle');
 return base+' — '+t(notice.reason==='choose_model'?'grok.notice.chooseModel':'grok.notice.noModel');
}

/** Local inference notices belong to Grok, never to the Little Fat Fish alert. */
export function GrokAnchorNotice(){
 const notice=useGrokNotice();
 const {t}=useI18n();
 if(!notice||notice.kind==='ready')return null;
 if(notice.kind==='error'){
  return <span className="grok-anchor-alert" data-grok-notice="error" aria-hidden="true">!</span>;
 }
 return <span className="grok-anchor-bubble" data-grok-notice={notice.reason} aria-hidden="true">
  {t(notice.reason==='choose_model'?'grok.notice.chooseModel':'grok.notice.noModel')}
 </span>;
}