import { useState } from 'react';
import { filterScrolls, listScrolls, scrollMark, scrollVerdict } from '../../engine/archive/archive-query';
import type { DataSource, Verdict } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { DataSourceTag } from './DataSourceTag';
import { localTime } from './format';

const ORDERED_VERDICTS: readonly Verdict[] = [
  'pending',
  'accepted',
  'rejected',
  'revision_requested',
  'blocked',
  'empty',
  'unknown',
];
const SOURCES: readonly DataSource[] = ['live', 'replay', 'test'];

/** 档案室目录：星光梅金羊皮纸风格；每个 Artifact_Key 一个卷轴，verdict 与 Data_Source 两组筛选（Requirement 15，无文本输入框）。 */
export function ArchiveCatalog({ compact = false, wide = false, showTabs = true, onArchiveClose, folioMode = false, sourceMode }: { compact?: boolean; wide?: boolean; showTabs?: boolean; onArchiveClose?: () => void; folioMode?: boolean; sourceMode?: 'LIVE'|'REPLAY'|'TEST'|null } = {}) {
  const snap = useEngineSnapshot();
  const ui = useUi();
  const { t, lang } = useI18n();
  const scrolls = listScrolls(snap.archive);
  const f = ui.catalogFilter;
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase();
  const shown = filterScrolls(scrolls, f).filter(({record})=>{
    if(!needle)return true;
    const a=record.event.artifact;
    return a && [a.title,a.summary,a.source_url,a.run_id,a.candidate_id].some(value=>value?.toLocaleLowerCase().includes(needle));
  });
  const mode = sourceMode === undefined ? snap.connection.mode : sourceMode;
  const showTestFilter = snap.connection.allowTest || scrolls.some((s) => s.record.dataSource === 'test');
  const visibleSources = showTestFilter ? SOURCES : SOURCES.filter((s) => s !== 'test');

  const chip = (active: boolean) =>
    `focus-ring rounded border px-2 py-0.5 text-[11.5px] font-semibold transition ${
      active
        ? 'border-[#e5bc7a]/85 bg-[#ebbd77]/25 text-[#ffe6bd]'
        : 'border-[#c6a483]/30 bg-transparent text-[#decbba] hover:border-[#e5bc7a]/55 hover:bg-[#ebbd77]/10'
    }`;

  const tabBtn = (active: boolean) =>
    `focus-ring inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[13px] font-medium transition ${
      active
        ? 'border-[#d9aa69]/60 bg-[#ae7d45]/25 text-[#ffe4b0]'
        : 'border-transparent bg-transparent text-[#e1c8b7] hover:bg-[#ae7d45]/10'
    }`;

  if (!ui.catalogOpen) {
    const chestOpening = ui.isOpeningChest;
    return (
      <button
        type="button"
        className="focus-ring pointer-events-auto rounded-md border border-[#bd975f]/80 bg-[linear-gradient(150deg,rgba(45,32,42,0.95),rgba(26,21,34,0.97))] px-3.5 py-2 text-[13px] font-semibold text-[#f8ead4] shadow-[0_8px_24px_rgba(16,10,20,0.65)] transition hover:border-[#e5bc7a] hover:brightness-110"
        onClick={() => {
          if (!chestOpening) ui.setCatalogOpen(true);
        }}
        data-catalog-collapsed={chestOpening ? 'chest-opening' : 'closed'}
      >
        {chestOpening ? `🧰 ${t('archive.chest.opening')}` : `📜 ${t('archive.toggle.show')}`}
      </button>
    );
  }

  return (
    <section
      className={`pointer-events-auto relative flex max-h-full min-h-0 ${wide ? 'w-full' : 'w-[min(365px,calc(100vw-24px))]'} flex-col overflow-hidden rounded-md border border-[#bd975f]/80 bg-[radial-gradient(ellipse_at_3%_0%,rgba(74,52,43,0.85),transparent_81%),linear-gradient(150deg,rgba(45,32,42,0.95),rgba(26,21,34,0.97))] text-[#f8ead4] shadow-[0_13px_40px_rgba(16,10,20,0.65),inset_0_0_0_4px_rgba(27,21,34,0.49),inset_0_0_0_5px_rgba(186,139,75,0.21)]`}
      aria-label={t('archive.title')}
      data-folio-catalog={folioMode?'true':undefined}
      data-archive-catalog
    >
      {/* 四角细金框线 */}
      <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5 z-10 h-3.5 w-3.5 border-t border-l border-[#e5bc7a]/90" />
      <span aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5 z-10 h-3.5 w-3.5 border-t border-r border-[#e5bc7a]/90" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 h-3.5 w-3.5 border-b border-l border-[#e5bc7a]/90" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 h-3.5 w-3.5 border-b border-r border-[#e5bc7a]/90" />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">

      <div className="border-b border-[#c99d63]/30 px-5 pt-4 pb-3">
        {!folioMode&&<div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold tracking-[0.2em] text-[#e5bc7a] uppercase">✦ {t('archive.kicker')}</div>
            <h2 className="mt-1 font-[var(--font-hand)] text-[22px] leading-tight font-semibold tracking-wide text-[#f8ead4]">
              {t('scene.archive')}
            </h2>
          </div>
          <button
            type="button"
            className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded border border-[#c99d63]/35 bg-[#241c28]/70 text-[16px] text-[#f3d4a4] transition hover:bg-[#54382f]"
            aria-label={t('archive.toggle.hide')}
            title={t('archive.toggle.hide')}
            onClick={onArchiveClose ?? ui.closeCatalog}
          >
            ×
          </button>
        </div>}

        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-[#e0cdbb]">
          {mode === 'REPLAY' && (
            <>
              <DataSourceTag source="replay" />
              <span>{t('archive.snapshotMeta')}</span>
            </>
          )}
          {mode === 'LIVE' && (
            <>
              <DataSourceTag source="live" />
              <span>{t('archive.liveMeta')}</span>
            </>
          )}
          {mode === 'TEST' && (
            <>
              <DataSourceTag source="test" />
              <span>{t('archive.testMeta')}</span>
            </>
          )}
          {mode === null && (
            <>
              <span className="inline-flex items-center rounded border border-[#8a7662]/70 bg-[#3a2c24] px-1.5 py-px font-mono text-[0.72em] font-bold tracking-wider text-[#e6cf9f]">
                IDLE
              </span>
              <span>{t('archive.idleMeta')}</span>
            </>
          )}
        </div>

        {showTabs && <div className="mt-3.5 flex flex-wrap gap-2" role="group" aria-label={t('archive.title')}>
          <button
            type="button"
            aria-pressed={f.verdict !== 'accepted'}
            className={tabBtn(f.verdict !== 'accepted')}
            onClick={() => ui.openScrollBasket('all')}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.6]" aria-hidden="true">
              <path d="M5 3h14c1.6 0 2.5 1.3 2.5 3s-1 3-2.5 3h-1V6M5 3c1.5 0 2.5 1.3 2.5 3v11c0 2 1 4 3 4h8c2 0 3-2 3-4H12c.1 2-1 4-2 4M5 3C3.5 3 2.5 4.3 2.5 6H5m5 4h5m-5 3h5" />
            </svg>
            <span>{t('archive.tab.scrolls')}</span>
          </button>
          <button
            type="button"
            aria-pressed={f.verdict === 'accepted'}
            className={tabBtn(f.verdict === 'accepted')}
            onClick={compact ? () => ui.openScrollBasket('accepted') : ui.openChest}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.6]" aria-hidden="true">
              <path d="M3 10V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2H3Zm0 0v8h18v-8m-11 0v4h4v-4" />
            </svg>
            <span>{t('archive.tab.chest')}</span>
          </button>
        </div>}
      </div>

      <div className="space-y-2 border-b border-[#c99d63]/30 px-5 py-2.5">
        {folioMode ? <label className="flex items-center gap-2 rounded-md border border-[#c99d63]/50 bg-[#17121c]/65 px-3 py-1.5 text-sm text-[#eed5aa]">
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="8" cy="8" r="4.5"/><path d="m11.5 11.5 4 4"/></svg>
          <input className="w-full min-w-0 bg-transparent p-1 outline-none placeholder:text-[#bd9a86] focus-visible:ring-1 focus-visible:ring-[#d0a76a]" type="search"
            aria-label={t('archive.search')} placeholder={t('archive.search')} value={search} onChange={e=>setSearch(e.currentTarget.value)} />
        </label> : <p className="text-[11.5px] text-[#ceb8a9]">{t('archive.hint')}</p>}
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('archive.filter.verdict')}>
          <span className="mr-1 text-[11.5px] font-semibold text-[#e5bc7a]">{t('archive.filter.verdict')}</span>
          <button
            type="button"
            aria-pressed={f.verdict === 'all'}
            className={chip(f.verdict === 'all')}
            onClick={() => {
              ui.setCatalogFilter({ ...f, verdict: 'all' });
              if (ui.chest.phase === 'open_hold' || ui.chest.phase === 'opening') ui.closeChest();
            }}
          >
            {t('archive.filter.all')}
          </button>
          {ORDERED_VERDICTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={f.verdict === v}
              className={chip(f.verdict === v)}
              onClick={() => {
                ui.setCatalogFilter({ ...f, verdict: v });
                if (v !== 'accepted' && (ui.chest.phase === 'open_hold' || ui.chest.phase === 'opening')) ui.closeChest();
              }}
            >
              {t(`verdict.${v}`)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('archive.filter.source')}>
          <span className="mr-1 text-[11.5px] font-semibold text-[#e5bc7a]">{t('archive.filter.source')}</span>
          <button type="button" aria-pressed={f.source === 'all'} className={chip(f.source === 'all')} onClick={() => ui.setCatalogFilter({ ...f, source: 'all' })}>
            {t('archive.filter.all')}
          </button>
          {visibleSources.map((s) => (
            <button key={s} type="button" aria-pressed={f.source === s} className={chip(f.source === s)} onClick={() => ui.setCatalogFilter({ ...f, source: s })}>
              {s.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="text-[12px] font-semibold text-[#e5bc7a]" data-catalog-count={shown.length}>
          {t('archive.count', { n: shown.length })}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="p-4">
          <p className="rounded border border-dashed border-[#c99d63]/35 px-4 py-6 text-center text-[13px] text-[#e0c6b9]">
            {scrolls.length === 0 ? t('archive.emptyAll') : t('archive.empty')}
          </p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-3">
          {shown.map((s) => {
            const a = s.record.event.artifact;
            if (!a) return null;
            const verdict = scrollVerdict(s);
            const mark = scrollMark(s, snap.played);
            const chest = verdict === 'accepted';
            const selected = ui.drawerEventId === s.record.event.event_id;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  data-scroll={s.record.event.event_id}
                  className={`focus-ring w-full rounded border px-3 py-2.5 text-left text-[13px] transition ${
                    selected
                      ? 'border-[#e5bc7a] bg-[#886441]/45 shadow-[0_0_0_1px_rgba(229,188,122,0.45)]'
                      : chest
                        ? 'border-[#9d8ae6]/55 bg-[linear-gradient(135deg,rgba(61,47,75,0.72),rgba(44,32,52,0.78))] hover:border-[#ba9ae0]/85 hover:brightness-110'
                        : 'border-[#b58b53]/55 bg-[#64492e]/35 hover:border-[#dfb37a]/80 hover:bg-[#886441]/35'
                  }`}
                  onClick={() => ui.openDrawer(s.record.event.event_id, compact || ui.chest.phase === 'open_hold' ? 'chest' : 'scroll')}
                >
                  <div className="flex items-center gap-2 text-[11px] text-[#ceb8a9]">
                    <span>{chest ? `🧰 ${t('archive.group.chest')}` : `🧺 ${t('archive.group.basket')}`}</span>
                    <span className="ml-auto">{t('archive.records', { n: s.recordCount })}</span>
                  </div>
                  <div className="mt-1 break-words font-semibold text-[#f8ead4]">
                    {a.title.trim() === '' ? <span className="italic opacity-70">{t('field.notProvided')}</span> : a.title}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="rounded border border-[#d4a367]/45 bg-[#553a23]/60 px-1.5 py-px text-[11px] font-semibold text-[#ffda9d]">
                      {t(`verdict.${verdict}`)}
                    </span>
                    <DataSourceTag source={s.record.dataSource} />
                    <span className="text-[11px] text-[#ceb8a9]">{localTime(a.timestamp, lang)}</span>
                  </div>
                  {mark === 'burned' && (
                    <div className="mt-1.5 text-[12px] font-semibold text-[#ff9d7a]" data-mark="burned">
                      🔥 {t('archive.mark.burned')}
                    </div>
                  )}
                  {mark === 'awaiting' && (
                    <div className="mt-1.5 text-[12px] font-semibold text-[#f2c879]" data-mark="awaiting">
                      ⏳ {t('archive.mark.awaiting')}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </section>
  );
}
