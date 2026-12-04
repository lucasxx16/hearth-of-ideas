import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';

export const AUDIO_STORAGE_KEY = 'hearth.v1.audio';
const AUDIO_SRC = '/assets/audio/hearth-ambient.mp3';
const DEFAULT_VOLUME = 0.35;
const VOLUME_STEP = 0.05;

interface AudioPrefs {
  volume: number;
  muted: boolean;
}

function clampVolume(v: number): number {
  return Math.min(1, Math.max(0, Math.round(v * 100) / 100));
}

function readAudioPrefs(): AudioPrefs {
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { volume: DEFAULT_VOLUME, muted: true };
    const parsed = JSON.parse(raw) as Partial<AudioPrefs> | null;
    const volume =
      parsed && typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? clampVolume(parsed.volume)
        : DEFAULT_VOLUME;
    const muted = parsed && typeof parsed.muted === 'boolean' ? parsed.muted : true;
    return { volume, muted };
  } catch {
    return { volume: DEFAULT_VOLUME, muted: true };
  }
}

function writeAudioPrefs(prefs: AudioPrefs): void {
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage 不可用时静默降级
  }
}

/** 可选壁炉环境音（默认关闭、绝不自动播放、零外部请求）。挂载于 Dock 以便跨房间与隐藏番茄钟时持续播放。 */
export function AmbientAudio() {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [volume, setVolume] = useState<number>(() => readAudioPrefs().volume);
  // 永远默认关闭，只有用户显式点击切换按钮才开始播放（无自动播放）
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.volume = volume;
  }, [volume]);

  useEffect(() => {
    return () => {
      try {
        audioRef.current?.pause();
      } catch {
        // 忽略清理异常
      }
    };
  }, []);

  const toggle = () => {
    const el = audioRef.current;
    if (playing) {
      try {
        el?.pause();
      } catch {
        // 忽略暂停异常
      }
      setPlaying(false);
      writeAudioPrefs({ volume, muted: true });
      return;
    }
    if (el) {
      el.volume = volume;
      try {
        const res = el.play();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // jsdom 或受限环境中静默处理
      }
    }
    setPlaying(true);
    writeAudioPrefs({ volume, muted: false });
  };

  const adjustVolume = (delta: number) => {
    const next = clampVolume(volume + delta);
    setVolume(next);
    if (audioRef.current) audioRef.current.volume = next;
    writeAudioPrefs({ volume: next, muted: !playing });
  };

  const pct = Math.round(volume * 100);

  return (
    <div className="flex items-center gap-1.5 rounded-xl border-2 border-[#6b4a2c] bg-[#2a1a10] px-2 py-1 text-[#f3e4c4]" data-ambient-audio>
      <audio ref={audioRef} src={AUDIO_SRC} loop preload="none" />
      <button
        type="button"
        aria-pressed={playing}
        aria-label={t('audio.aria')}
        onClick={toggle}
        className={`focus-ring rounded-lg px-2.5 py-1 text-[13px] font-semibold transition ${
          playing ? 'bg-[#5a3a20] text-white' : 'text-[#f3e4c4] hover:bg-[#3a2616]'
        }`}
        data-audio-toggle
      >
        {playing ? `🔊 ${t('audio.on')}` : `🔈 ${t('audio.off')}`}
      </button>
      <div className="flex items-center gap-1 border-l border-[#6b4a2c] pl-1.5" role="group" aria-label={t('audio.volume')}>
        <button
          type="button"
          onClick={() => adjustVolume(-VOLUME_STEP)}
          disabled={volume <= 0}
          aria-label={`${t('audio.volume')} -`}
          title={`${t('audio.volume')} -`}
          className="focus-ring grid h-6 w-6 place-items-center rounded border border-[#6b4a2c] text-[13px] font-bold hover:bg-[#3a2616] disabled:cursor-not-allowed disabled:opacity-40"
        >
          −
        </button>
        <span className="w-9 text-center font-mono text-[11.5px] text-[#e6cf9f]" data-audio-volume>
          {pct}%
        </span>
        <button
          type="button"
          onClick={() => adjustVolume(VOLUME_STEP)}
          disabled={volume >= 1}
          aria-label={`${t('audio.volume')} +`}
          title={`${t('audio.volume')} +`}
          className="focus-ring grid h-6 w-6 place-items-center rounded border border-[#6b4a2c] text-[13px] font-bold hover:bg-[#3a2616] disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}
