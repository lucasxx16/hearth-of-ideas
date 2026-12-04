import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filterScrolls, listScrolls, scrollMark, scrollVerdict } from '../../src/engine/archive/archive-query';
import { VERDICTS, type DataSource } from '../../src/engine/types';
import { arbArchiveRecords } from '../arbitraries/events';

describe('档案查询', () => {
  // Feature: hearth-of-ideas-web-prototype, Property 21: 档案筛选完整性
  it('Property 21: 档案筛选完整性（Validates: Requirements 15.3, 15.4, 15.5）', () => {
    fc.assert(
      fc.property(arbArchiveRecords, fc.constantFrom<DataSource | 'all'>('all', 'live', 'replay', 'test'), (records, source) => {
        const scrolls = listScrolls(records);
        const all = filterScrolls(scrolls, { verdict: 'all', source });
        const perVerdict = VERDICTS.map((v) => filterScrolls(scrolls, { verdict: v, source }));
        expect(perVerdict.reduce((n, list) => n + list.length, 0)).toBe(all.length);
        for (const s of all) {
          expect(perVerdict.filter((list) => list.includes(s))).toHaveLength(1);
        }
        for (const v of VERDICTS) {
          const expected = scrolls.filter((s) => scrollVerdict(s) === v && (source === 'all' || s.record.dataSource === source));
          expect(filterScrolls(scrolls, { verdict: v, source })).toStrictEqual(expected);
        }
      }),
    );
  });

  // Feature: hearth-of-ideas-web-prototype, Property 22: 卷轴标记互斥
  it('Property 22: 卷轴标记互斥（Validates: Requirements 15.6, 15.7）', () => {
    fc.assert(
      fc.property(arbArchiveRecords, fc.array(fc.integer({ min: 0, max: 30 })), (records, playedIdx) => {
        const played = new Set(playedIdx.map((i) => `e-${i}`));
        for (const s of listScrolls(records)) {
          const mark = scrollMark(s, played);
          if (!played.has(s.record.event.event_id)) expect(mark).toBe('awaiting');
          else expect(mark).toBe(scrollVerdict(s) === 'rejected' ? 'burned' : 'none');
        }
      }),
    );
  });
});
