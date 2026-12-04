import { parseIsoInstant } from '../../engine/contract/iso-time';
import type { Lang } from '../../i18n/i18n';

/** 精确到秒的本地时间；无法解析时原样返回（不改写原文）。 */
export function localTime(iso: string, lang: Lang): string {
  const ms = parseIsoInstant(iso);
  if (ms === null) return iso;
  return localTimeMs(ms, lang);
}

export function localTimeMs(ms: number, lang: Lang): string {
  return new Date(ms).toLocaleString(lang, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
