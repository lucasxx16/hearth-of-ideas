import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseAgentEvent } from '../../src/engine/contract/parser';
import { printAgentEvent, toCanonicalJson } from '../../src/engine/contract/printer';
import { arbAgentEvent } from '../arbitraries/events';

const OPTIONAL_EVENT_KEYS = ['artifact', 'message'] as const;
const OPTIONAL_ARTIFACT_KEYS = ['license_spdx', 'license_source', 'compliance_note'] as const;

describe('事件契约', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 1: 解析与序列化往返
  it('Property 1: 解析与序列化往返（Validates: Requirements 4.6, 4.7）', () => {
    fc.assert(
      fc.property(arbAgentEvent, (e) => {
        const text = printAgentEvent(e);
        const r = parseAgentEvent(text);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        // 必填字段完全相等；存在的可选字段存在且相等；缺省的可选字段仍缺省
        expect(r.event).toStrictEqual(e);
        expect(toCanonicalJson(r.event)).toStrictEqual(toCanonicalJson(e));
        const printed = JSON.parse(text) as Record<string, unknown>;
        for (const k of OPTIONAL_EVENT_KEYS) expect(k in printed).toBe(k in e);
        if (e.artifact) {
          const pa = printed['artifact'] as Record<string, unknown>;
          for (const k of OPTIONAL_ARTIFACT_KEYS) expect(k in pa).toBe(k in e.artifact);
        }
        // 不输出 null 或空的占位值
        expect(text.includes(':null')).toBe(false);
      }),
    );
  });
});
