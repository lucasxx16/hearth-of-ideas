import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { licenseBadge } from '../../src/engine/provenance/license-badge';
import { classifySourceUrl } from '../../src/engine/provenance/source-url';
import { LICENSE_SOURCES } from '../../src/engine/types';
import { arbText } from '../arbitraries/events';

const arbSpdx = fc.option(fc.oneof(arbText(12), fc.constantFrom('', '   ', 'MIT', ' GPL-3.0-only ', 'CC-BY-SA-4.0')), {
  nil: undefined,
});

describe('来源详情视图', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 25: 授权徽章决策
  it('Property 25: 授权徽章决策（Validates: Requirements 13.2–13.5, 14.8）', () => {
    fc.assert(
      fc.property(arbSpdx, fc.option(fc.constantFrom(...LICENSE_SOURCES), { nil: undefined }), (spdx, source) => {
        const badge = licenseBadge(spdx, source);
        const has = spdx !== undefined && spdx.trim() !== '';
        if (source === 'none') {
          expect(badge).toStrictEqual(has ? { kind: 'no_license', conflictSpdx: spdx } : { kind: 'no_license' });
        } else if (source === 'unknown') {
          expect(badge).toStrictEqual({ kind: 'unknown' });
        } else if (source === 'github_api' || source === 'license_file') {
          expect(badge).toStrictEqual(has ? { kind: 'spdx', spdx, basis: source } : { kind: 'unknown' });
        } else {
          expect(badge).toStrictEqual(has ? { kind: 'spdx_basis_missing', spdx } : { kind: 'unknown' });
        }
        // 结果中出现的 SPDX 只能是输入原文；unknown 不含 SPDX；unknown 来源永远不是 no_license
        const shown = 'spdx' in badge ? badge.spdx : 'conflictSpdx' in badge ? badge.conflictSpdx : undefined;
        if (shown !== undefined) expect(shown).toBe(spdx);
        if (badge.kind === 'unknown') expect(Object.keys(badge)).toStrictEqual(['kind']);
        if (source === 'unknown') expect(badge.kind).not.toBe('no_license');
      }),
    );
  });

  // Feature: hearth-of-ideas-web-prototype, Property 26: 来源链接安全分类
  it('Property 26: 来源链接安全分类（Validates: Requirements 14.5, 14.6）', () => {
    const arbCase = (s: string) =>
      fc.array(fc.boolean(), { minLength: s.length, maxLength: s.length }).map((flags) =>
        s
          .split('')
          .map((c, i) => (flags[i] ? c.toUpperCase() : c))
          .join(''),
      );
    const arbUrl = fc.oneof(
      arbText(30),
      fc.webUrl(),
      fc.tuple(fc.constantFrom('', ' ', '\t', '\n  '), arbCase('https://'), arbText(20)).map(([a, b, c]) => a + b + c),
      fc.tuple(arbCase('http://'), arbText(20)).map(([a, b]) => a + b),
      fc.tuple(fc.constantFrom('javascript:', 'JavaScript:', 'data:', 'ftp://', 'file://', 'vbscript:', '//'), arbText(20)).map(
        ([a, b]) => a + b,
      ),
      fc.constantFrom('', '   ', 'https:/example.com', 'https//x', 'example.com/path'),
    );
    fc.assert(
      fc.property(arbUrl, (u) => {
        const d = classifySourceUrl(u);
        if (u.trim() === '') {
          expect(d).toStrictEqual({ kind: 'not_provided' });
        } else if (/^https?:\/\//i.test(u.trim())) {
          expect(d.kind).toBe('link');
          if (d.kind === 'link') {
            expect(d.text).toBe(u);
            expect(/^https?:\/\//i.test(d.href)).toBe(true);
          }
        } else {
          expect(d).toStrictEqual({ kind: 'invalid', text: u });
        }
      }),
    );
  });
});
