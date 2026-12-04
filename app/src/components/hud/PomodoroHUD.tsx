import { formatMmSs, remainingSeconds } from '../../engine/pomodoro';
import type { PomodoroMode } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineCommands, useEngineSnapshot, useNow } from '../../react/engine-context';

const MODES: PomodoroMode[] = ['focus', 'short_break', 'long_break', 'idle'];

/** 右侧羊皮纸番茄钟（Requirement 10.1、10.2、10.10、11.12）。剩余时间总是由 endsAt - now 计算。 */
export function PomodoroHUD() {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const { t } = useI18n();
  const now = useNow(250);
  const p = snap.pomodoro;
  const secs = remainingSeconds(p, now);
  // 演出期间队首仍留在 Director_Queue 中（完成后才出队），"等待播送"不计正在播放的那一条
  const waiting = snap.queue.length - (snap.current ? 1 : 0);
  return (
    <section className="parchment pointer-events-auto max-h-full w-[min(244px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-3" aria-label={t('pomo.title')} data-pomodoro-mode={p.mode}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[14.5px] font-bold">{t('pomo.title')}</h2>
        <span className="text-[11.5px] text-[#6b5034]">{t(`pomo.current.${p.mode}`)}</span>
      </div>
      <div className="my-1.5 text-center font-mono text-[36px] font-bold leading-none tracking-wider" data-remaining>
        {secs === null ? <span className="text-[22px] font-sans">{t('pomo.mode.idle')}</span> : formatMmSs(secs)}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {MODES.map((m) => {
          const active = p.mode === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={active}
              onClick={() => cmd.setPomodoroMode(m)}
              className={`focus-ring rounded-lg border-2 px-2 py-1.5 text-[13px] font-semibold ${
                active ? 'border-[#7a2f12] bg-[#b6532a] text-white shadow-inner' : 'border-[#a8865a] bg-[#f7ecd2] text-[#3a2816] hover:bg-[#efdcb3]'
              }`}
            >
              {t(`pomo.mode.${m}`)}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={snap.focusQuiet}
        onClick={() => cmd.setFocusQuiet(!snap.focusQuiet)}
        className="focus-ring mt-3 flex w-full items-start gap-2 rounded-lg p-1 text-left text-[12.5px] leading-snug hover:bg-[#efdcb3]"
      >
        <span className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-[#8a6a3f] p-0.5 transition ${snap.focusQuiet ? 'bg-[#b6532a]' : 'bg-[#d8c39a]'}`}>
          <span className={`h-3 w-3 rounded-full bg-white transition ${snap.focusQuiet ? 'translate-x-4' : ''}`} />
        </span>
        <span>{t('pomo.quiet')}</span>
      </button>
      <div className="mt-2 space-y-0.5 text-[12px] text-[#6b5034]">
        {snap.pending.length > 0 && <div data-buffered={snap.pending.length}>✦ {t('pomo.buffered', { n: snap.pending.length })}</div>}
        {waiting > 0 && <div>{t('pomo.queueWaiting', { n: waiting })}</div>}
        {snap.connection.mode === null && snap.queue.length > 0 && <div>{t('pomo.idleNoSource')}</div>}
      </div>
    </section>
  );
}
