import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { filterScrolls, listScrolls, scrollMark, scrollVerdict } from '../engine/archive/archive-query';
import type { DataSource, Verdict } from '../engine/types';
import { useI18n } from '../i18n/I18nProvider';
import { useEngineSnapshot } from '../react/engine-context';
import { useUi } from '../components/ui-state';
import { localTime } from '../components/hud/format';
import { ArchiveGlyph, ArchiveStars } from './ArchiveGlyph';
import './ArchiveFolio.css';

const verdicts: readonly Verdict[] = ['pending','accepted','rejected','revision_requested','blocked','empty','unknown'];
const sources: readonly DataSource[] = ['live','replay','test'];

export function ArchiveFolio({heading,entry,close,replay,initialPage='scrolls',sessions,undo}: {
 heading: string; entry: 'scrolls'|'chest'|'rejected'; close: () => void; replay: () => void;
 initialPage?:'scrolls'|'sessions'|'undo'; sessions?:ReactNode; undo?:ReactNode;
}) {
 const ui = useUi(), snap = useEngineSnapshot(), {t,lang} = useI18n();
 const zh = lang.startsWith('zh');
 const [page,setPage]=useState(initialPage);
 const [search,setSearch] = useState('');
 const [filters,setFilters] = useState(false);
 const filterButton = useRef<HTMLButtonElement>(null);
 const scrollBody = useRef<HTMLDivElement>(null);
 const catalogPosition = useRef<number | null>(null);
 useLayoutEffect(() => {
  if (!ui.drawerEventId && catalogPosition.current!==null && scrollBody.current) {
   scrollBody.current.scrollTop=catalogPosition.current;
   catalogPosition.current=null;
  }
 },[ui.drawerEventId]);
 const sourceLabel = (source: DataSource) => ({replay: zh?'历史快照 · REPLAY':'Historical snapshot · REPLAY',live:zh?'实时记录 · LIVE':'Live records · LIVE',test:zh?'测试记录 · TEST':'Test records · TEST'})[source];
 const defaultVerdict = entry==='chest'?'accepted':entry==='rejected'?'rejected':'all';
 const f = ui.catalogFilter;
 const needle = search.trim().toLocaleLowerCase();
 const scrolls = listScrolls(snap.archive);
 const showTest = snap.connection.allowTest || scrolls.some(s=>s.record.dataSource==='test');
 const shown = filterScrolls(scrolls,f).filter(({record})=>{
  const a = record.event.artifact;
  return !needle || !!a && [a.title,a.summary,a.source_url,a.run_id,a.candidate_id].some(v=>v?.toLocaleLowerCase().includes(needle));
 });
 const visibleSources = new Set(shown.map(s=>s.record.dataSource));
 const singleSource = visibleSources.size===1 ? [...visibleSources][0] : undefined;
 const filterText = [
  f.verdict!=='all'&&f.verdict!==defaultVerdict?t(`verdict.${f.verdict}`):'',
  f.source!=='all'?f.source.toUpperCase():'',
 ].filter(Boolean).join(' · ');
 const isFiltered = !!needle || f.verdict!==defaultVerdict || f.source!=='all';
 const reset = () => {setSearch(''); ui.setCatalogFilter({verdict:defaultVerdict,source:'all'});};
 const closeFilters = () => {setFilters(false);filterButton.current?.focus();};
 return <section className="archive-leaf" data-archive-catalog aria-label={heading}
    onKeyDown={e=>{
     if(e.key!=='Escape')return;
     if(filters){e.preventDefault();e.stopPropagation();closeFilters();}
     else if(search && e.target instanceof HTMLInputElement && e.target.type==='search'){
      e.preventDefault();e.stopPropagation();setSearch('');
     }
    }}>
   <header className="archive-leaf-head">
    <ArchiveStars/>
    <span className="archive-edition-seal"><ArchiveGlyph kind={entry==='chest'?'chest':entry==='rejected'?'flame':'scroll'}/></span>
    <div>
     <p className="archive-leaf-kicker"><span aria-hidden="true">✦</span> {zh?'思考炉 · 星光档案室':'HEARTH · STARLIGHT ARCHIVE'}</p>
     <h1>{zh?'星光档案室':'Starlight Archive'}</h1>
    </div>
    <button type="button" className="archive-leaf-close" aria-label={zh?'关闭此面板':'Close popup'} onClick={close}>×</button>
   </header>
   {sessions&&undo&&<nav className="archive-section-nav" aria-label={zh?'档案室栏目':'Archive sections'}>
    {(['scrolls','sessions','undo'] as const).map(id=><button key={id} type="button" data-archive-page={id} aria-pressed={page===id}
     onClick={()=>{setPage(id);setFilters(false);}}>
     <ArchiveGlyph kind={id==='scrolls'?'scroll':id==='sessions'?'ledger':'undo'}/><span>{(zh?{scrolls:'卷轴',sessions:'会话记录',undo:'撤销'}:{scrolls:'Scrolls',sessions:'Session log',undo:'Undo'})[id]}</span>
    </button>)}
   </nav>}
   {page!=='scrolls'?<div className="archive-leaf-body archive-sections-body" key={page}>{page==='sessions'?sessions:undo}</div>:<>
   <p className="archive-collection-caption" data-archive-collection>{entry==='chest'?(zh?'宝箱 · 已入藏':'Chest · Collected'):entry==='rejected'?(zh?'右筐 · 已退回':'Right basket · Returned'):(zh?'左筐 · 全部卷轴':'Left basket · All scrolls')}</p>
   <div className="archive-leaf-tools">
    <label className="archive-leaf-search">
     <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="8" cy="8" r="4.5"/><path d="m11.5 11.5 4 4"/></svg>
     <input type="search" aria-label={t('archive.search')} placeholder={zh?'搜索卷轴':'Search scrolls'} value={search} onChange={e=>setSearch(e.currentTarget.value)}/>
    </label>
    <button type="button" className="archive-leaf-tab" ref={filterButton} aria-expanded={filters} aria-controls="archive-folio-filters" onClick={()=>setFilters(!filters)}>
     {zh?'筛选':'Filters'} <span aria-hidden="true">{filters?'−':'+'}</span>
    </button>
   </div>
   {filterText&&<div className="archive-leaf-active"><span>{filterText}</span><button type="button" onClick={reset}>{zh?'重置':'Reset'}</button></div>}
   <div className="archive-leaf-body" data-archive-scroll-body ref={scrollBody}>
   {filters&&<div className="archive-leaf-filters" id="archive-folio-filters">
    <fieldset><legend>{t('archive.filter.verdict')}</legend>
     {(['all',...verdicts] as const).map(v=><button type="button" key={v} aria-pressed={f.verdict===v} onClick={()=>ui.setCatalogFilter({...f,verdict:v})}>
      {v==='all'?t('archive.filter.all'):t(`verdict.${v}`)}
     </button>)}
    </fieldset>
    <fieldset><legend>{t('archive.filter.source')}</legend>
     {(['all',...sources.filter(s=>s!=='test'||showTest)] as const).map(s=><button type="button" key={s} aria-pressed={f.source===s} onClick={()=>ui.setCatalogFilter({...f,source:s})}>
      {s==='all'?t('archive.filter.all'):s.toUpperCase()}
     </button>)}
    </fieldset>
    <button type="button" className="archive-leaf-filter-done" onClick={closeFilters}>{zh?'查看卷轴':'See scrolls'}</button>
   </div>}
   {shown.length>0&&<div className="archive-leaf-index"><span data-folio-source={singleSource}>{singleSource?sourceLabel(singleSource):zh?'多种来源':'Mixed sources'}</span><span data-catalog-count={shown.length}>{t('archive.count',{n:shown.length})}</span></div>}
   {shown.length===0?<div className="archive-leaf-empty" data-catalog-count={0}>
    <p>{scrolls.length===0?t('archive.emptyAll'):t('archive.empty')}</p>
    {isFiltered&&<button type="button" onClick={reset}>{zh?'清除搜索与筛选':'Clear search and filters'}</button>}
   </div>:<ul className="archive-leaf-list">
    {shown.map(s=>{
     const a=s.record.event.artifact;
     if(!a)return null;
     const verdict=scrollVerdict(s), mark=scrollMark(s,snap.played);
     return <li key={s.key}><button type="button" className="archive-leaf-scroll" data-scroll={s.record.event.event_id}
       onClick={()=>{
        catalogPosition.current=scrollBody.current?.scrollTop ?? 0;
        ui.openDrawer(s.record.event.event_id, entry==='chest'?'chest':'scroll');
       }}>
      <div>
       <div className="archive-leaf-scroll-title">{a.title.trim()||t('field.notProvided')}</div>
       <div className="archive-leaf-scroll-meta">
        <span data-folio-verdict={verdict}>{t(`verdict.${verdict}`)}</span>
        <span data-folio-entry-source={s.record.dataSource}>{s.record.origin==='pytorch'?'PyTorch · LOCAL':s.record.dataSource.toUpperCase()}</span>
        <span>{localTime(a.timestamp,lang)}</span>
       </div>
       {mark==='burned'||mark==='awaiting'?<div className="archive-leaf-mark" data-mark={mark}>{t(`archive.mark.${mark}`)}</div>:null}
      </div>
      <span className="archive-leaf-arrow" aria-hidden="true">›</span>
     </button></li>;
    })}
   </ul>}
   </div>
   <footer className="archive-leaf-foot"><button type="button" onClick={replay}>{zh?'历史回放':'Historical replay'}</button></footer>
   </>}
 </section>;
}
