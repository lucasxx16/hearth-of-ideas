import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ArchiveEntriesV7, ArchivePopupV7, ArchiveWallV7 } from './desktop/ArchiveV7';
import { DesktopImp } from './desktop/DesktopImp';
import { DesktopRunKeys } from './desktop/DesktopRunKeys';
import { ArchiveDesktop, ArchiveWallpaper, desktopRole } from './desktop/ArchiveDesktop';
import { ArchiveDockV5, ArchivePanelV5, ArchiveWallpaperV5 } from './desktop/ArchiveV5';
import { createBrowserLoader } from './assets/loader';
import { validateManifest } from './assets/manifest-validate';
import { manifestEntries } from './assets/state-bindings';
import { createHearthEngine } from './engine/engine';
import { readStoredLanguage, writeStoredLanguage } from './engine/persistence/persistence';
import type { EventSourceLike, FetchText, KeyValueStorage } from './engine/ports';
import { I18nProvider } from './i18n/I18nProvider';
import { resolveInitialLanguage } from './i18n/i18n';
import { AssetProvider } from './react/assets-context';
import { EngineProvider } from './react/engine-context';
import './index.css';

function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // 隐私模式等情况下访问 localStorage 会抛错
  }
}

const fetchText: FetchText = async (url) => {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, text: await res.text() };
  } catch {
    return { ok: false };
  }
};

const storage = browserStorage();

// 首屏渲染前确定语言（Requirement 3.5、3.6）
const navLangs = navigator.languages && navigator.languages.length > 0 ? navigator.languages : [navigator.language];
const initialLang = resolveInitialLanguage(readStoredLanguage(storage), navLangs);
document.documentElement.lang = initialLang;

const params = new URLSearchParams(window.location.search);

// 开发模式试看转场手感：?transitionMs=1800（300–4000）。超过 1000 不满足 Requirement 1.3，只用于比较
function devTransitionMs(): number | undefined {
  if (!import.meta.env.DEV) return undefined;
  const raw = params.get('transitionMs');
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(4000, Math.max(300, Math.round(n))) : undefined;
}
const transitionMs = devTransitionMs();

const isLocalhost = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
// 本机预览显式带 ?demo=test 时开放手动 TEST · 互动演示入口（绝不默认选中，不影响线上发布默认行为）
const allowTest = import.meta.env.DEV || (isLocalhost && params.get('demo') === 'test');

// 启动只恢复本地状态并停在 IDLE · No source：不发任何网络请求、不播放（design D8）
const engine = createHearthEngine({
  clock: { now: () => Date.now() },
  scheduler: {
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h as number),
  },
  storage,
  eventSourceFactory: (url) => new EventSource(url) as unknown as EventSourceLike,
  fetchText,
  logger: console,
  config: { allowTest, focusDaybook: desktopRole==='wall-v7'||(isLocalhost&&params.get('v7')==='wall-v7'&&params.get('desktop-loop')==='1'), archiveReader: (isLocalhost && params.get('paired') === '1') || desktopRole === 'popup-v7' || desktopRole === 'entries-v7' || desktopRole === 'keys-v9' || desktopRole === 'imp-v10',
    ...(desktopRole === 'wall-v7' ? { liveUrl: 'http://127.0.0.1:4178/__hearth_mcp/events' } : isLocalhost && params.get('v7') === 'wall-v7' && params.get('desktop-loop') === '1' ? { liveUrl: 'http://127.0.0.1:4178/__hearth_mcp/events' } : {}), ...(transitionMs !== undefined ? { transitionMs } : {}) },
});

if (desktopRole === 'popup-v7' || desktopRole === 'entries-v7' || (isLocalhost && params.get('paired') === '1')) window.addEventListener('storage', (e) => {
  if (e.key === 'hearth.v1.archive' || e.key === 'hearth.v1.played' || e.key === 'hearth.v1.focusDaybook') engine.refreshSharedArchive();
});
const loader = createBrowserLoader();
const validity = validateManifest(manifestEntries(), (m) => console.warn(m));

const calibrateParam = params.get('calibrate');
const calibrate = import.meta.env.DEV && calibrateParam !== null && calibrateParam !== '0';

if (import.meta.env.DEV) {
  (window as unknown as { __hearth?: unknown }).__hearth = engine;
}
if (import.meta.hot) {
  import.meta.hot.dispose(() => engine.dispose());
}

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root missing');
const layoutV7 = desktopRole ?? params.get('v7');
if (desktopRole === 'pet' || (layoutV7 === 'entries-v7' || layoutV7 === 'keys-v9' || layoutV7 === 'imp-v10')) {
  document.documentElement.style.background = 'transparent';
  document.body.style.background = 'transparent';
}
const layoutV5 = desktopRole ?? params.get('v5');
if (isLocalhost && params.get('desktop-preview') === '1') createRoot(rootEl).render(
  <main style={{display:'grid',gridTemplateColumns:'minmax(0, 2fr) minmax(330px, 1fr)',height:'100vh',background:'#211724'}}>
    <iframe title="Hearth wallpaper preview" src="?v7=wall-v7&desktop-loop=1" style={{width:'100%',height:'100%',border:0}}/>
    <iframe title="Hearth archive and connection" src="?v7=popup-v7&entry=menu&paired=1" style={{width:'100%',height:'100%',border:0}}/>
  </main>,
);
else if (layoutV5 === 'wall-v5') createRoot(rootEl).render(<ArchiveWallpaperV5 />);
else if (layoutV5 === 'dock-v5') createRoot(rootEl).render(<ArchiveDockV5 />);
else if (desktopRole === 'wallpaper') createRoot(rootEl).render(<ArchiveWallpaper />);
else createRoot(rootEl).render(
  <StrictMode>
    <I18nProvider initialLang={initialLang} onPersist={(lang) => writeStoredLanguage(storage, lang)}>
      <EngineProvider engine={engine}>
        <AssetProvider loader={loader} validity={validity}>
          {layoutV7 === 'imp-v10' ? <DesktopImp /> : layoutV7 === 'keys-v9' ? <DesktopRunKeys /> : layoutV7 === 'wall-v7' ? <ArchiveWallV7 /> : layoutV7 === 'entries-v7' ? <ArchiveEntriesV7 /> : layoutV7 === 'popup-v7' ? <ArchivePopupV7 /> : layoutV5 === 'panel-v5' ? <ArchivePanelV5 /> : desktopRole === 'pet' || desktopRole === 'preview' || params.get('archive-preview') === '1'
            ? <ArchiveDesktop native={desktopRole === 'pet'} />
            : <App calibrate={calibrate} showReference={calibrate && calibrateParam === 'ref'} />}
        </AssetProvider>
      </EngineProvider>
    </I18nProvider>
  </StrictMode>,
);
