export type Lang = 'zh-CN' | 'en';
export const LANGS: readonly Lang[] = ['zh-CN', 'en'];

export type Dict = Record<string, string>;
export type Params = Record<string, string | number>;
export type Translator = (lang: Lang, key: string, params?: Params) => string;

/**
 * English-first judging profile: use a stored explicit choice; otherwise start
 * in English. The Chinese toggle remains available and persists the choice.
 */
export function resolveInitialLanguage(stored: string | null | undefined, _navigatorLanguages: readonly string[]): Lang {
  if (stored === 'zh-CN' || stored === 'en') return stored;
  return 'en';
}

function interpolate(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/**
 * Requirement 3.8、3.9：当前语言缺失 → 另一语言并警告；两种语言都缺失 → 返回键名并警告。
 * 每个"键 + 语言"组合在一次会话中至多警告一次。
 */
export function createTranslator(dicts: { 'zh-CN': Partial<Dict>; en: Partial<Dict> }, warn: (message: string) => void): Translator {
  const warned = new Set<string>();
  const warnOnce = (id: string, message: string) => {
    if (warned.has(id)) return;
    warned.add(id);
    warn(message);
  };
  return (lang, key, params) => {
    const own = dicts[lang][key];
    if (own !== undefined) return interpolate(own, params);
    const otherLang: Lang = lang === 'zh-CN' ? 'en' : 'zh-CN';
    const other = dicts[otherLang][key];
    if (other !== undefined) {
      warnOnce(`${lang}:${key}`, `[i18n] missing key "${key}" in ${lang}`);
      return interpolate(other, params);
    }
    warnOnce(`*:${key}`, `[i18n] missing key "${key}" in zh-CN and en`);
    return key;
  };
}
