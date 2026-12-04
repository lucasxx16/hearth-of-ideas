import { useEffect } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineCommands, useEngineSnapshot, useNow } from '../../react/engine-context';
import { useUi } from '../ui-state';

/** 连接面板：点击小z狐的木牌打开；重连成功或离开 LIVE 后自动关闭（Requirement 6.6、6.7、6.9、6.10）。不是模态框。 */
export function ConnectionPanel() {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const ui = useUi();
  const { t } = useI18n();
  const now = useNow(500);
  const live = snap.connection.live;
  const mode = snap.connection.mode;
  const { setConnPanelOpen } = ui;
  useEffect(() => {
    if (mode !== 'LIVE' || live.status === 'connected') setConnPanelOpen(false);
  }, [mode, live.status, setConnPanelOpen]);
  if (!ui.connPanelOpen) return null;
  const status = live.attemptInFlight ? t('conn.status.reconnecting') : t('conn.status.disconnected');
  const secs = live.nextRetryAt !== undefined ? Math.max(0, Math.ceil((live.nextRetryAt - now) / 1000)) : null;
  const btn = 'focus-ring w-full rounded-lg border-2 px-3 py-2 text-[13.5px] font-semibold';
  return (
    <section className="parchment pointer-events-auto max-h-full min-h-0 w-[min(340px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-4" aria-label={t('conn.title')} data-connection-panel>
      <h2 className="text-[15px] font-bold">{t('conn.title')}</h2>
      <p className="mt-1 text-[13px]">{t('conn.status', { status })}</p>
      {secs !== null && !live.attemptInFlight && <p className="text-[12.5px] text-[#6b5034]">{t('conn.nextRetry', { s: secs })}</p>}
      <p className="mt-2 text-[12px] leading-snug text-[#6b5034]">{t('conn.note')}</p>
      <div className="mt-3 space-y-2">
        <button type="button" className={`${btn} border-[#2f7d4a] bg-[#e3f2e6] hover:bg-[#d2ebd8]`} onClick={() => cmd.reconnectLive()}>
          {t('conn.reconnect')}
        </button>
        <button type="button" className={`${btn} border-[#6d5bd0] bg-[#ece8fb] hover:bg-[#dfd9f7]`} onClick={() => cmd.setConnectionMode('REPLAY')}>
          {t('conn.toReplay')}
        </button>
        {snap.connection.allowTest && (
          <button type="button" className={`${btn} border-[#c98a12] bg-[#fbefd2] hover:bg-[#f6e3b6]`} onClick={() => cmd.setConnectionMode('TEST')}>
            {t('conn.toTest')}
          </button>
        )}
        <button type="button" className={`${btn} border-[#a8865a] bg-transparent hover:bg-[#efdcb3]`} onClick={() => ui.setConnPanelOpen(false)}>
          {t('conn.close')}
        </button>
      </div>
    </section>
  );
}
