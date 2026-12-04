import {describe, expect, it} from 'vitest';
import {createTranslator, resolveInitialLanguage} from '../../src/i18n/i18n';
import {en} from '../../src/i18n/messages.en';
import {zhCN} from '../../src/i18n/messages.zh-CN';

describe('English-first localization', () => {
  it('defaults a fresh profile to English and keeps an explicit Chinese choice', () => {
    expect(resolveInitialLanguage(null, ['zh-CN', 'zh'])).toBe('en');
    expect(resolveInitialLanguage(undefined, ['en-US'])).toBe('en');
    expect(resolveInitialLanguage('zh-CN', ['en-US'])).toBe('zh-CN');
    expect(resolveInitialLanguage('en', ['zh-CN'])).toBe('en');
  });

  it('has key parity for newly integrated strings', () => {
    const zhKeys = Object.keys(zhCN);
    const enKeys = Object.keys(en);
    expect(enKeys.sort()).toEqual(zhKeys.sort());
    for (const key of ['connect.apps', 'connect.error.launch_timeout', 'grok.megaphone', 'archive.task.restore']) {
      expect(en[key as keyof typeof en]).toBeTruthy();
      expect(zhCN[key as keyof typeof zhCN]).toBeTruthy();
    }
  });

  it('does not fall back to Chinese on an English screen for integrated strings', () => {
    const translate = createTranslator({'zh-CN': zhCN, en}, () => undefined);
    expect(translate('en', 'connect.connect')).toBe('Connect');
    expect(translate('en', 'grok.send')).toBe('Ask');
    expect(translate('en', 'archive.task.restore')).toBe('Restore as Draft');
    expect(translate('en', 'archive.task.stage.needs_input')).toBe('Needs your attention');
    expect(translate('zh-CN', 'connect.connect')).toBe('连接');
  });
});