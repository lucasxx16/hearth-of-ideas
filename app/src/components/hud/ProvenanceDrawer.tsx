import { useEffect, useRef } from 'react';
import type { LicenseBadgeView } from '../../engine/provenance/license-badge';
import { toProvenanceView, type FieldDisplay, type ProvenanceFieldValue } from '../../engine/provenance/provenance-view';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { DataSourceTag } from './DataSourceTag';
import { localTime } from './format';

function NotProvided() {
  const { t } = useI18n();
  return <span className="italic text-[#8a6f4f]">{t('field.notProvided')}</span>;
}

function Raw(props: { d: FieldDisplay; mono?: boolean }) {
  if (props.d.kind === 'not_provided') return <NotProvided />;
  // 完整原文，不截断、不翻译；经 React 文本节点渲染，不使用 dangerouslySetInnerHTML
  return <span className={`whitespace-pre-wrap break-words ${props.mono ? 'font-mono text-[12.5px]' : ''}`}>{props.d.text}</span>;
}

function FieldValue(props: { f: ProvenanceFieldValue }) {
  const { t } = useI18n();
  const f = props.f;
  switch (f.field) {
    case 'source_url':
      if (f.display.kind === 'not_provided') return <NotProvided />;
      if (f.display.kind === 'link') {
        return (
          <a href={f.display.href} target="_blank" rel="noopener noreferrer" className="break-all text-[#7a2f12] underline">
            {f.display.text}
          </a>
        );
      }
      return (
        <span>
          <span className="break-all font-mono text-[12.5px]">{f.display.text}</span>{' '}
          <span className="rounded bg-[#c0262d] px-1.5 text-[11px] font-bold text-white">{t('drawer.invalidLink')}</span>
        </span>
      );
    case 'license_source':
      return f.labelKey ? <span>{t(f.labelKey)}</span> : <NotProvided />;
    case 'verdict':
      return (
        <span>
          <span className="font-semibold">{t(`verdict.${f.verdict}`)}</span> <code className="text-[11px] text-[#6b5034]">{f.verdict}</code>
        </span>
      );
    case 'data_source':
      return <DataSourceTag source={f.source} />;
    default:
      return <Raw d={f.display} mono={f.field === 'run_id' || f.field === 'candidate_id' || f.field === 'timestamp' || f.field === 'license_spdx'} />;
  }
}

export function LicenseBadge(props: { badge: LicenseBadgeView }) {
  const { t } = useI18n();
  const b = props.badge;
  const chip = 'inline-flex flex-wrap items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-[13px]';
  switch (b.kind) {
    case 'spdx':
      return (
        <span className={`${chip} border-[#2f7d4a] bg-[#e3f2e6]`} data-license-badge="spdx">
          <code className="font-bold">{b.spdx}</code>
          <span className="text-[12px]">{t('license.badge.basis', { basis: t(`license.source.${b.basis}`) })}</span>
        </span>
      );
    case 'spdx_basis_missing':
      return (
        <span className={`${chip} border-[#c98a12] bg-[#fbefd2]`} data-license-badge="spdx_basis_missing">
          <code className="font-bold">{b.spdx}</code>
          <span className="rounded bg-[#c98a12] px-1 text-[11px] font-bold text-white">{t('license.badge.basisMissing')}</span>
        </span>
      );
    case 'no_license':
      return (
        <span className={`${chip} border-[#7a2f12] bg-[#f6ddd0]`} data-license-badge="no_license">
          <span className="font-semibold">{t('license.badge.noLicense')}</span>
          {b.conflictSpdx !== undefined && (
            <>
              <code>{b.conflictSpdx}</code>
              <span className="rounded bg-[#7a2f12] px-1 text-[11px] font-bold text-white">{t('license.badge.basisConflict')}</span>
            </>
          )}
        </span>
      );
    case 'unknown':
      return (
        <span className={`${chip} border-[#8a8178] bg-[#ece8e2]`} data-license-badge="unknown">
          {t('license.badge.unknown')}
        </span>
      );
  }
}

/** 半透明羊皮纸详情抽屉（Requirement 14）：非模态 dialog，Esc 或关闭按钮关闭，打开时焦点移入、关闭后回到触发元素。 */
export function ProvenanceDrawer({ folio = false }: { folio?: boolean } = {}) {
  const snap = useEngineSnapshot();
  const ui = useUi();
  const { t, lang } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const eventId = ui.drawerEventId;
  const record = eventId ? snap.archive.find((r) => r.event.event_id === eventId) : undefined;
  const view = record ? toProvenanceView(record, snap.archive) : null;
  const { closeDrawer } = ui;

  useEffect(() => {
    if (!eventId) return;
    if (!returnFocus.current) returnFocus.current = document.activeElement as HTMLElement | null;
    headingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventId, closeDrawer]);
  useEffect(() => {
    if (eventId) return;
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && document.contains(el)) el.focus();
  }, [eventId]);

  if (!eventId || !view || !record) return null;
  const byField = (name: ProvenanceFieldValue['field']) => view.fields.find(f => f.field === name);
  const title = byField('title');
  const summary = byField('summary');
  const source = byField('source_url');
  const burned = record.event.artifact?.verdict === 'rejected' && snap.played.has(record.event.event_id);
  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="provenance-title"
      className="parchment pointer-events-auto flex max-h-full min-h-0 w-[min(420px,calc(100vw-24px))] flex-col rounded-2xl bg-opacity-95"
      style={{ opacity: 0.97 }}
      data-provenance-drawer={view.eventId}
    >
      <div className="flex items-center gap-2 border-b border-[#c9a978] px-4 py-3">
        <h2 id="provenance-title" ref={headingRef} tabIndex={-1} className="flex-1 text-[16px] font-bold outline-none">
          {folio ? (lang.startsWith('zh') ? '卷轴详情' : 'Scroll notes') : t('drawer.title')}
        </h2>
        <DataSourceTag source={view.dataSource} />
        <button type="button" className="focus-ring rounded-lg border border-[#8a6a3f] px-2.5 py-1 text-[13px] hover:bg-[#efdcb3]" onClick={closeDrawer}>
          {folio ? (lang.startsWith('zh') ? '返回' : 'Back') : t('drawer.close')}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[13.5px]">
        {folio && <article className="archive-leaf-story">
          {title && <h3><FieldValue f={title} /></h3>}
          {summary && <p><FieldValue f={summary} /></p>}
          {source && <div className="archive-leaf-story-source"><span>{t('field.source_url')}</span> <FieldValue f={source} /></div>}
        </article>}
        {view.dataSource === 'test' && <p className="mb-2 rounded-lg bg-[#fbefd2] px-2 py-1 text-[12.5px] text-[#7a5310]">{t('drawer.testNote')}</p>}
        {view.downgrade && <p className="mb-2 rounded-lg bg-[#fbefd2] px-2 py-1 text-[12.5px] text-[#7a5310]">{t('drawer.downgrade')}</p>}
        {burned && <p className="mb-2 rounded-lg bg-[#f6ddd0] px-2 py-1 text-[12.5px] font-semibold text-[#7a2f12]">🔥 {t('drawer.burned')}</p>}
        <div className="mb-3">
          <div className="mb-1 text-[12px] font-bold text-[#6b5034]">{t('drawer.license')}</div>
          <LicenseBadge badge={view.badge} />
        </div>
        <dl className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-[120px_1fr]">
          {view.fields.filter(f => !folio || !['title','summary','source_url'].includes(f.field)).map((f) => (
            <div key={f.field} className="contents" data-field={f.field}>
              <dt className="text-[12px] font-bold text-[#6b5034]">{t(`field.${f.field}`)}</dt>
              <dd className="min-w-0">
                <FieldValue f={f} />
              </dd>
            </div>
          ))}
        </dl>
        <h3 className="mb-1 mt-4 text-[12px] font-bold text-[#6b5034]">{t('drawer.history')}</h3>
        <ol className="space-y-1">
          {view.history.map((h) => (
            <li key={h.eventId} className="flex flex-wrap items-center gap-2 rounded bg-[#efdcb3]/60 px-2 py-1 text-[12px]">
              <DataSourceTag source={h.dataSource} />
              <span className="font-semibold">{t(`etype.${h.type}`)}</span>
              <span className="text-[#6b5034]">{localTime(h.timestamp, lang)}</span>
              <code className="break-all text-[11px]">{h.eventId}</code>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
