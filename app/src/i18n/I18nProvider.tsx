import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createTranslator, type Lang, type Params } from './i18n';
import { en } from './messages.en';
import { zhCN, type MessageKey } from './messages.zh-CN';

const translate = createTranslator({ 'zh-CN': zhCN, en }, (m) => console.warn(m));

interface I18nValue {
  lang: Lang;
  setLang(lang: Lang): void;
  /** 只翻译界面文案；事件原文字段永不经过这里（Requirement 3.7） */
  t(key: MessageKey | (string & {}), params?: Params): string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider(props: { initialLang: Lang; onPersist(lang: Lang): void; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(props.initialLang);
  const { onPersist } = props;
  const setLang = useCallback(
    (next: Lang) => {
      setLangState(next);
      onPersist(next);
    },
    [onPersist],
  );
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18nValue>(() => ({ lang, setLang, t: (key, params) => translate(lang, key, params) }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{props.children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(I18nContext);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}
