import type { LicenseSource } from '../types';

export type LicenseBadgeView =
  | { kind: 'spdx'; spdx: string; basis: 'github_api' | 'license_file' }
  | { kind: 'spdx_basis_missing'; spdx: string }
  /** 未授权，预设保留所有权利；同时带 SPDX 时附"依据冲突" */
  | { kind: 'no_license'; conflictSpdx?: string }
  /** 授权状态未知，不含 SPDX */
  | { kind: 'unknown' };

/**
 * 决策表见 design："来源详情视图模型"。只使用事件载荷原文，不推断、不补全（Requirement 13）。
 * spdx 判空用 trim 后的值，展示时仍用原文。
 */
export function licenseBadge(spdx?: string, source?: LicenseSource): LicenseBadgeView {
  const hasSpdx = typeof spdx === 'string' && spdx.trim() !== '';
  switch (source) {
    case 'none':
      return hasSpdx ? { kind: 'no_license', conflictSpdx: spdx } : { kind: 'no_license' };
    case 'unknown':
      return { kind: 'unknown' };
    case 'github_api':
    case 'license_file':
      return hasSpdx ? { kind: 'spdx', spdx: spdx as string, basis: source } : { kind: 'unknown' };
    case undefined:
      return hasSpdx ? { kind: 'spdx_basis_missing', spdx: spdx as string } : { kind: 'unknown' };
  }
}

/** license_source 的文案键；缺省为 null（字段行显示"未提供"）。 */
export function licenseSourceLabelKey(source?: LicenseSource): string | null {
  return source === undefined ? null : `license.source.${source}`;
}
