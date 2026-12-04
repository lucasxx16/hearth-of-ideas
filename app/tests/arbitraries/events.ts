import fc from 'fast-check';
import {
  EVENT_TYPES,
  LICENSE_SOURCES,
  VERDICTS,
  type AgentEvent,
  type ArchiveRecord,
  type DataSource,
  type EventType,
  type ResearchArtifact,
} from '../../src/engine/types';

function pad(n: number, w = 2): string {
  return String(Math.abs(n)).padStart(w, '0');
}

/** 把 epoch 毫秒格式化为带时区偏移的 ISO 8601（含可变位数的小数秒）。 */
export function isoWithOffset(epochMs: number, offsetMinutes: number, fracDigits: number): string {
  const local = new Date(epochMs + offsetMinutes * 60_000);
  const date = `${pad(local.getUTCFullYear(), 4)}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`;
  const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
  const frac = fracDigits > 0 ? '.' + (pad(local.getUTCMilliseconds(), 3) + '000000').slice(0, fracDigits) : '';
  const tz =
    offsetMinutes === 0
      ? 'Z'
      : `${offsetMinutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offsetMinutes) / 60))}:${pad(Math.abs(offsetMinutes) % 60)}`;
  return `${date}T${time}${frac}${tz}`;
}

export const arbTimestamp: fc.Arbitrary<string> = fc
  .record({
    ms: fc.integer({ min: Date.UTC(1971, 0, 1), max: Date.UTC(2099, 11, 31) }),
    offset: fc.oneof(fc.constant(0), fc.integer({ min: -12 * 60, max: 14 * 60 })),
    frac: fc.integer({ min: 0, max: 9 }),
  })
  .map(({ ms, offset, frac }) => isoWithOffset(ms, offset, frac));

/** 任意 Unicode 文本（code point 数受限，保证 UTF-16 长度不超过上限）。 */
export const arbText = (maxCodePoints = 40): fc.Arbitrary<string> =>
  fc.string({ unit: 'binary', maxLength: maxCodePoints });

export const arbEventId: fc.Arbitrary<string> = fc.oneof(
  fc.string({ unit: 'binary', minLength: 1, maxLength: 64 }).filter((s) => s.length >= 1 && s.length <= 128),
  fc.constant('x'.repeat(128)),
  fc.constant('a'),
);

export const arbMessage: fc.Arbitrary<string> = fc.oneof(
  { weight: 5, arbitrary: arbText(60) },
  { weight: 1, arbitrary: fc.constant('m'.repeat(2000)) },
);

export const arbArtifact: fc.Arbitrary<ResearchArtifact> = fc.record(
  {
    run_id: arbText(20),
    candidate_id: arbText(20),
    title: arbText(),
    summary: arbText(80),
    source_url: fc.oneof(
      fc.constant(''),
      fc.webUrl(),
      arbText(30),
      fc.constant('javascript:alert(1)'),
      fc.constant('  https://example.com/x  '),
    ),
    license_spdx: fc.oneof(fc.constantFrom('MIT', 'GPL-3.0-only', 'CC-BY-NC-4.0', '', '   '), arbText(12)),
    license_source: fc.constantFrom(...LICENSE_SOURCES),
    compliance_note: arbText(60),
    verdict: fc.constantFrom(...VERDICTS),
    verdict_reason: arbText(80),
    timestamp: fc.oneof(arbTimestamp, arbText(20)),
    is_replay: fc.boolean(),
  },
  {
    requiredKeys: [
      'run_id',
      'candidate_id',
      'title',
      'summary',
      'source_url',
      'verdict',
      'verdict_reason',
      'timestamp',
      'is_replay',
    ],
    noNullPrototype: true,
  },
) as fc.Arbitrary<ResearchArtifact>;

export const arbEventType: fc.Arbitrary<EventType> = fc.constantFrom(...EVENT_TYPES);

export function arbAgentEventOf(type: fc.Arbitrary<EventType> = arbEventType, id: fc.Arbitrary<string> = arbEventId): fc.Arbitrary<AgentEvent> {
  return fc.record(
    {
      event_id: id,
      type,
      artifact: arbArtifact,
      message: arbMessage,
      timestamp: arbTimestamp,
    },
    { requiredKeys: ['event_id', 'type', 'timestamp'], noNullPrototype: true },
  ) as fc.Arbitrary<AgentEvent>;
}

export const arbAgentEvent: fc.Arbitrary<AgentEvent> = arbAgentEventOf();

export const arbDataSource: fc.Arbitrary<DataSource> = fc.constantFrom('live', 'replay', 'test');

/** 一组带 artifact 的存档记录（seq 唯一递增），用于档案查询类属性。 */
export const arbArchiveRecords: fc.Arbitrary<ArchiveRecord[]> = fc
  .array(
    fc.record({
      key: fc.integer({ min: 0, max: 5 }),
      artifact: arbArtifact,
      source: arbDataSource,
      type: arbEventType,
      withArtifact: fc.boolean(),
    }),
    { maxLength: 25 },
  )
  .map((items) =>
    items.map((it, i): ArchiveRecord => {
      const artifact: ResearchArtifact = { ...it.artifact, run_id: `run-${it.key}`, candidate_id: `cand-${it.key % 3}` };
      const event: AgentEvent = { event_id: `e-${i}`, type: it.type, timestamp: '2026-11-20T00:00:00Z' };
      if (it.withArtifact) event.artifact = artifact;
      return { seq: i, receivedAt: 1_000 + i, dataSource: it.source, event };
    }),
  );
