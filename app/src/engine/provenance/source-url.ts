export type UrlDisplay =
  | { kind: 'link'; href: string; text: string }
  | { kind: 'invalid'; text: string }
  | { kind: 'not_provided' };

const SAFE_SCHEME = /^https?:\/\//i;

/**
 * Requirement 14.5、14.6：trim 后为空 → 未提供；以 http(s):// 开头（不区分大小写）→ 新标签页链接；
 * 其余（javascript:、data:、ftp://、无协议文本…）→ 不可点击的纯文本 + "链接无效"。显示文本始终为原文。
 */
export function classifySourceUrl(value: unknown): UrlDisplay {
  if (typeof value !== 'string' || value.trim() === '') return { kind: 'not_provided' };
  const trimmed = value.trim();
  if (SAFE_SCHEME.test(trimmed)) return { kind: 'link', href: trimmed, text: value };
  return { kind: 'invalid', text: value };
}
