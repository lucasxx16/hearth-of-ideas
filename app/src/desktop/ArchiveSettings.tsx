import type { FishApp } from './fish-connections';
import { useI18n } from '../i18n/I18nProvider';
import {useWeatherPreference,WEATHER_STATES} from './weather-preference';
import {ConnectApps,type AppConnection,type ConnectSource} from './ConnectApps';
import './ArchiveSettings.css';
import './HearthAppPicker.css';

interface Props {
  close(): void;
  replay(): void;
  quit(): void;
  pet(action: 'hide' | 'show' | 'left' | 'right'): void;
  impVisible: boolean;
  connectApp?(app:FishApp):Promise<AppConnection>;
  openLocal?():void;
  source?:ConnectSource;
}

export function ArchiveSettings({ close, replay, quit, pet, impVisible, source, connectApp, openLocal }: Props) {
  const { lang, t } = useI18n();
  const zh = lang.startsWith('zh');
  const [weather,setWeather]=useWeatherPreference();
  const weatherLabels=zh?{sun:'晴日',rain:'夜雨',storm:'雷雨',snow:'飘雪',cycle:'自动轮换'}:{sun:'Sunny',rain:'Night rain',storm:'Storm',snow:'Snowfall',cycle:'Auto cycle'};
  return (
    <div className="archive-leaf archive-settings" data-archive-settings>
      <header className="archive-leaf-head">
        <div>
          <p className="archive-leaf-kicker"><span aria-hidden="true">✦</span> {zh ? '思考炉' : 'HEARTH OF IDEAS'}</p>
          <h1>{zh ? '设置' : 'Settings'}</h1>
        </div>
        <button type="button" className="archive-leaf-close" aria-label={zh ? '关闭弹窗' : 'Close popup'} onClick={close}>×</button>
      </header>
      <section className="archive-settings-section" aria-labelledby="archive-settings-source">
        <div className="archive-settings-row">
          <h2 id="archive-settings-source">{t('connect.apps')}</h2>
        </div>
        {connectApp||source?<ConnectApps source={source} connectApp={connectApp} openLocal={openLocal}/>:
         <p className="archive-settings-note">{zh?'在桌面版连接应用。':'Connect apps in the desktop version.'}</p>}
        <div className="archive-settings-actions"><button type="button" onClick={replay}>{zh?'历史回放':'Historical replay'}</button></div>
      </section>
      <section className="archive-settings-section" aria-labelledby="archive-settings-weather">
        <div className="archive-settings-row">
          <h2 id="archive-settings-weather">{zh?'主厅窗景':'Hearth weather'}</h2>
          <span className="archive-settings-status">{zh?'本地':'Local'}</span>
        </div>
        <div className="archive-settings-weather">
          {([...WEATHER_STATES,'cycle'] as const).map(kind=><button type="button" key={kind} data-weather-choice={kind}
            aria-pressed={weather===kind} onClick={()=>setWeather(kind)}>{weatherLabels[kind]}</button>)}
        </div>
      </section>
      <section className="archive-settings-section" aria-labelledby="archive-settings-pet">
        <div className="archive-settings-row">
          <h2 id="archive-settings-pet">{zh ? '契约小恶魔' : 'Contract Imp'}</h2>
          <span className="archive-settings-status">{zh ? '桌宠' : 'Desktop pet'}</span>
        </div>
        <div className="archive-settings-actions">
          <button type="button" onClick={() => pet(impVisible ? 'hide' : 'show')}>
            {impVisible ? (zh ? '隐藏桌宠' : 'Hide pet') : (zh ? '显示桌宠' : 'Show pet')}
          </button>
          <button type="button" onClick={() => pet('left')}>{zh ? '演示 · 左飞' : 'Demo · Fly left'}</button>
          <button type="button" onClick={() => pet('right')}>{zh ? '演示 · 右飞' : 'Demo · Fly right'}</button>
        </div>
        <p className="archive-settings-note">{zh ? '演示仅播放本地动画。' : 'Demos play local animation only.'}</p>
      </section>
      <footer className="archive-settings-foot">
        <button type="button" onClick={quit}>{zh ? '退出桌宠' : 'Quit'}</button>
      </footer>
    </div>
  );
}
