import { useState } from 'react';
import { TEST_SCENARIO_IDS } from '../../engine/test-data/scenarios';
import { isRooftopScenario } from '../../engine/test-data/rooftop';
import { SCENERY_PLATFORMS, type SceneryPlatform } from '../../rooftop/scenery';
import type { TestScenarioId } from '../../engine/types';
import { useI18n } from '../../i18n/I18nProvider';
import { useEngineCommands, useEngineSnapshot } from '../../react/engine-context';
import { useUi } from '../ui-state';
import { AmbientAudio } from './AmbientAudio';

/** 底部 Dock：专注计时、研究档案、小屋记事、▶ 回放事件（Requirement 7.5、7.10、7.13、16.1）。 */
export function Dock() {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const ui = useUi();
  const { t } = useI18n();
  const mode = snap.connection.mode;
  const running = snap.replay.running;
  const [testPlatforms, setTestPlatforms] = useState<SceneryPlatform[]>([]);
  // IDLE（No source）与 LIVE 下禁用；回放中禁用
  const disabledReason =
    mode === null
      ? t('dock.replay.disabledIdle')
      : mode === 'LIVE'
        ? t('dock.replay.disabledLive')
        : mode === 'REPLAY' && !snap.connection.replayAvailable
          ? t('dock.replay.noSnapshot')
          : null;
  const replayDisabled = running || disabledReason !== null;
  const btn = 'focus-ring rounded-xl border-2 px-4 py-2 text-[14px] font-semibold transition';
  const on = 'border-[#e6cf9f] bg-[#5a3a20] text-white';
  const off = 'border-[#6b4a2c] bg-[#2a1a10] text-[#f3e4c4] hover:bg-[#3a2616]';
  return (
    <nav className="relative z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-center gap-2 border-t border-[#5a3c22] bg-[#1e130b]/95 px-3 py-2" aria-label={t('dock.aria')}>
      <button type="button" className={`${btn} ${ui.showPomodoro ? on : off}`} aria-pressed={ui.showPomodoro} onClick={ui.togglePomodoro}>
        ⏳ {t('dock.timer')}
      </button>
      <button
        type="button"
        className={`${btn} ${snap.scene.scene === 'archive' ? on : off}`}
        aria-pressed={snap.scene.scene === 'archive'}
        onClick={() => cmd.requestScene('archive')}
      >
        📜 {t('dock.archive')}
      </button>
      <button type="button" className={`${btn} ${ui.showLog ? on : off}`} aria-pressed={ui.showLog} onClick={ui.toggleLog}>
        🕯 {t('dock.log')}
      </button>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={`${btn} ${replayDisabled ? 'cursor-not-allowed border-[#4a3624] bg-[#22160d] text-[#8d7a62]' : 'border-[#ffcf73] bg-[#8a4b1d] text-white hover:bg-[#a35a24]'}`}
          disabled={replayDisabled}
          aria-disabled={replayDisabled}
          title={disabledReason ?? undefined}
          onClick={() => cmd.playDataset(testPlatforms)}
          data-replay-button
        >
          {running ? t('dock.replay.running') : t('dock.replay')}
        </button>
        {mode === 'TEST' && (
          <label className="flex items-center gap-1.5 text-[13px] text-[#e6cf9f]">
            {t('dock.scenario')}
            <select
              className="focus-ring rounded-md border border-[#8a6a3f] bg-[#2a1a10] px-2 py-1 text-[13px] text-[#f3e4c4]"
              value={snap.replay.scenario}
              disabled={running}
              onChange={(e) => cmd.setTestScenario(e.target.value as TestScenarioId)}
            >
              {TEST_SCENARIO_IDS.map((id) => (
                <option key={id} value={id}>
                  {t(`scenario.${id}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === 'TEST' && isRooftopScenario(snap.replay.scenario) && (
          <fieldset
            className="m-0 flex items-center gap-1 border-0 p-0 text-[13px] text-[#e6cf9f]"
            aria-label={t('rooftop.previewPlatforms')}
            disabled={running}
          >
            <span>{t('rooftop.previewPlatforms')}</span>
            {SCENERY_PLATFORMS.map((platform) => {
              const selected = testPlatforms.includes(platform);
              return <button
                key={platform}
                type="button"
                className={`focus-ring rounded border px-1.5 py-0.5 font-semibold ${selected ? on : off}`}
                aria-pressed={selected}
                data-test-platform={platform}
                onClick={() => setTestPlatforms((prev) => prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform])}
              >
                {platform === 'github' ? 'GitHub' : platform === 'reddit' ? 'Reddit' : 'X'}
              </button>;
            })}
          </fieldset>
        )}

        {disabledReason && !running && <span className="text-[12px] text-[#a8927a]">{disabledReason}</span>}
      </div>
      <AmbientAudio />
    </nav>
  );
}
