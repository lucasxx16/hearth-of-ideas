import { buildLog, type LogEntry } from '../../engine/event-log';
import type { SystemEntry } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { DataSourceTag } from './DataSourceTag';
import { localTime, localTimeMs } from './format';

function systemText(e: SystemEntry, t: (k: string, p?: Record<string, string | number>) => string): string {
  switch (e.kind) {
    case 'unparseable':
      return t('log.sys.unparseable', { path: e.path, reason: t(`parse.reason.${e.reason}`) });
    case 'persist_failed':
      return t('log.sys.persist_failed', { target: t(`persist.target.${e.target}`) });
    case 'restore_dropped':
      return t('log.sys.restore_dropped', { target: t(`persist.target.${e.target}`), eventId: e.eventId });
    case 'replay_summary':
      return t('log.sys.replay_summary', {
        mode: e.mode,
        emitted: e.emitted,
        duplicateSkipped: e.duplicateSkipped,
        invalidSkipped: e.invalidSkipped,
      });
  }
}

/** 小屋记事：按接收时间倒序列出事件条目与系统条目（Requirement 16.3、16.4、16.7）。 */
export function EventLogPanel() {
  const snap = useEngineSnapshot();
  const ui = useUi();
  const { t, lang } = useI18n();
  const entries: LogEntry[] = buildLog(snap.archive, snap.systemLog);
  return (
    <section className="parchment pointer-events-auto flex max-h-full min-h-0 w-[min(420px,calc(100vw-24px))] flex-col rounded-2xl" aria-label={t('log.title')}>
      <h2 className="border-b border-[#c9a978] px-4 py-2 text-[15px] font-bold">{t('log.title')}</h2>
      {entries.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[#6b5034]">{t('log.empty')}</p>
      ) : (
        <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2" data-log-list>
          {entries.map((e) => {
            if (e.kind === 'event') {
              const r = e.record;
              const clickable = r.event.artifact !== undefined;
              const body = (
                <>
                  <div className="flex items-center gap-2">
                    <DataSourceTag source={r.dataSource} />
                    <span className="font-semibold">{t(`etype.${r.event.type}`)}</span>
                    <code className="text-[11px] text-[#6b5034]">{r.event.type}</code>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11.5px] text-[#6b5034]">
                    <span>{localTime(r.event.timestamp, lang)}</span>
                    <code className="break-all">{r.event.event_id}</code>
                  </div>
                </>
              );
              return (
                <li key={`e-${e.seq}`} data-log-entry="event">
                  {clickable ? (
                    <button
                      type="button"
                      className="focus-ring w-full rounded-lg border border-transparent px-2 py-1.5 text-left text-[13px] hover:border-[#c9a978] hover:bg-[#efdcb3]"
                      onClick={() => ui.openDrawer(r.event.event_id, 'log')}
                      title={t('log.openDetail')}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="px-2 py-1.5 text-[13px] opacity-90">{body}</div>
                  )}
                </li>
              );
            }
            return (
              <li key={`s-${e.seq}`} data-log-entry="system" className="rounded-lg bg-[#e9d6ad]/60 px-2 py-1.5 text-[12.5px]">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#6b5034] px-1.5 text-[11px] font-bold text-white">{t('log.sys')}</span>
                  <span className="text-[11.5px] text-[#6b5034]">{localTimeMs(e.receivedAt, lang)}</span>
                </div>
                <div className="mt-0.5 break-words">{systemText(e.entry, t)}</div>
                {e.entry.kind === 'unparseable' && (
                  <pre className="mt-1 max-h-20 overflow-auto whitespace-pre-wrap break-all rounded bg-[#f7ecd2] p-1 text-[10.5px]">{e.entry.rawPreview}</pre>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
