import type { ConnectionMode, StatusNotice } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineCommands, useEngineSnapshot, useNow } from '../../react/engine-context';

const NOTICE_MS = 8000;

function noticeText(n: StatusNotice, t: (k: string, p?: Record<string, string | number>) => string): string {
  return t(`notice.${n.kind}`, n.params);
}

/** 顶栏：初始显示 IDLE · No source；来源选择、语言切换与 Status_Notice（Requirement 3.2、5.8–5.10）。 */
export function TopBar() {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const { t, lang, setLang } = useI18n();
  const now = useNow(500);
  const mode = snap.connection.mode;
  const live = snap.connection.live;

  const options: { mode: ConnectionMode | null; label: string; hint: string }[] = [
    { mode: null, label: t('top.source.idle'), hint: t('top.source.idleHint') },
    { mode: 'LIVE', label: t('top.source.live'), hint: t('top.source.liveHint') },
    { mode: 'REPLAY', label: t('top.source.replay'), hint: t('top.source.replayHint') },
  ];
  // TEST 入口只在开发构建中出现（design：Test_Adapter）
  if (snap.connection.allowTest) options.push({ mode: 'TEST', label: t('top.source.test'), hint: t('top.source.testHint') });

  let liveText = '';
  if (mode === 'LIVE') {
    if (live.status === 'disconnected') liveText = live.attemptInFlight ? t('top.live.reconnecting') : t('top.live.disconnected');
    else liveText = t(`top.live.${live.status}`);
  }
  const notice = snap.notice && now - snap.notice.at < NOTICE_MS ? snap.notice : null;
  const modeColor: Record<string, string> = { LIVE: 'bg-[#2f9e5b]', REPLAY: 'bg-[#6d5bd0]', TEST: 'bg-[#c98a12]', IDLE: 'bg-[#5b4632]' };

  return (
    <header className="relative z-30 flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[#5a3c22] bg-[#1e130b]/95 px-4 py-1.5 text-[14px] text-[#f3e4c4]">
      <div className="flex items-baseline gap-2">
        <span className="text-[18px] font-bold tracking-wide">{t('app.title')}</span>
        <span className="hidden text-[12px] opacity-70 lg:inline">{t('app.subtitle')}</span>
      </div>

      <div className="flex items-center gap-1" role="radiogroup" aria-label={t('top.source.label')}>
        <span className="mr-1 text-[12px] opacity-70">{t('top.source.label')}</span>
        {options.map((o) => {
          const active = o.mode === mode;
          return (
            <button
              key={o.mode ?? 'IDLE'}
              type="button"
              role="radio"
              aria-checked={active}
              title={o.hint}
              data-mode={o.mode ?? 'IDLE'}
              onClick={() => cmd.setConnectionMode(o.mode)}
              className={`focus-ring rounded-md border px-2.5 py-1 font-mono text-[13px] font-bold transition ${
                active ? `${modeColor[o.mode ?? 'IDLE']} border-[#f3e4c4] text-white` : 'border-[#6b4a2c] bg-transparent text-[#e6cf9f] hover:bg-[#3a2616]'
              }`}
            >
              {o.label}
            </button>
          );
        })}
        {snap.connection.replayChecking && <span className="ml-2 text-[12px] opacity-80">{t('top.replay.checking')}</span>}
        {liveText && <span className="ml-2 text-[12px] opacity-90" data-live-status={live.status}>{liveText}</span>}
      </div>

      <div className="min-w-0 flex-1 truncate text-right text-[13px] text-[#ffd98a]" aria-live="off" data-status-notice={notice?.kind ?? ''}>
        {notice ? noticeText(notice, t) : ''}
      </div>

      <button
        type="button"
        className="focus-ring rounded-md border border-[#8a6a3f] px-2.5 py-1 text-[13px] hover:bg-[#3a2616]"
        aria-label={t('top.lang.aria')}
        onClick={() => setLang(lang === 'zh-CN' ? 'en' : 'zh-CN')}
      >
        <span className="font-bold">{t('top.lang.current')}</span>
        <span className="opacity-60"> / {t('top.lang.other')}</span>
      </button>
    </header>
  );
}
