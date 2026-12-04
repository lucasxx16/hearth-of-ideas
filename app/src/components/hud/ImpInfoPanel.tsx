import { licenseBadge } from '../../engine/provenance/license-badge';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { DataSourceTag } from './DataSourceTag';
import { LicenseBadge } from './ProvenanceDrawer';

const CONFLICTS = ['imp.conflict.gpl', 'imp.conflict.ccbysa', 'imp.conflict.ccbync', 'imp.conflict.model'] as const;

/** 契约小恶魔说明面板：展示真实已到达的合规/授权记录（若无则诚实说明），以及静态 4 类典型授权冲突。 */
export function ImpInfoPanel() {
  const snap = useEngineSnapshot();
  const ui = useUi();
  const { t } = useI18n();
  if (!ui.impPanelOpen) return null;

  const recentAudits = snap.archive
    .filter(
      (r) =>
        r.event.type.startsWith('compliance.') ||
        Boolean(r.event.artifact?.license_spdx?.trim() || r.event.artifact?.compliance_note?.trim()),
    )
    .sort((a, b) => b.seq - a.seq)
    .slice(0, 5);

  return (
    <section
      className="parchment pointer-events-auto max-h-full min-h-0 w-[min(380px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-4"
      aria-label={t('imp.title')}
      data-imp-panel
    >
      <h2 className="text-[15px] font-bold">{t('imp.title')}</h2>
      <p className="mt-1 text-[12px] text-[#6b5034]">{t('imp.verifiedNote')}</p>
      <p className="mt-2 text-[12.5px] leading-snug">{t('imp.sourceNote')}</p>

      <h3 className="mt-3 text-[12.5px] font-bold">{t('imp.recentTitle')}</h3>
      {recentAudits.length === 0 ? (
        <p className="mt-1 text-[12px] italic text-[#6b5034]">{t('imp.noComplianceEvents')}</p>
      ) : (
        <ul className="mt-1.5 max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
          {recentAudits.map((r) => {
            const a = r.event.artifact;
            const badge = licenseBadge(a?.license_spdx, a?.license_source);
            const hasTitle = Boolean(a?.title && a.title.trim() !== '');
            const hasNote = Boolean(a?.compliance_note && a.compliance_note.trim() !== '');
            return (
              <li key={r.event.event_id} className="rounded-lg border border-[#c9a978] bg-[#f7ecd2]/80 px-2.5 py-2 text-[12px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <DataSourceTag source={r.dataSource} />
                  <span className="font-semibold">{t(`etype.${r.event.type}`)}</span>
                </div>
                {hasTitle && <div className="mt-1 break-words font-medium text-[#3a2816]">{a?.title}</div>}
                <div className="mt-1">
                  <LicenseBadge badge={badge} />
                </div>
                {hasNote && <div className="mt-1 whitespace-pre-wrap break-words text-[11.5px] text-[#6b5034]">{a?.compliance_note}</div>}
                {a && (
                  <button
                    type="button"
                    onClick={() => ui.openDrawer(r.event.event_id, 'log')}
                    className="focus-ring mt-1.5 text-[11.5px] font-semibold text-[#7a2f12] underline hover:brightness-110"
                  >
                    {t('log.openDetail')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h3 className="mt-3 text-[12.5px] font-bold">{t('imp.conflictsTitle')}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-[12.5px] leading-snug">
        {CONFLICTS.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <button
        type="button"
        className="focus-ring mt-3 w-full rounded-lg border-2 border-[#a8865a] px-3 py-1.5 text-[13px] font-semibold hover:bg-[#efdcb3]"
        onClick={() => ui.setImpPanelOpen(false)}
      >
        {t('imp.close')}
      </button>
    </section>
  );
}
