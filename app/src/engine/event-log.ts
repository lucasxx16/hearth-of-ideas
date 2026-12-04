import type { ArchiveRecord, ParseErrorReason, PersistTarget, SystemEntry, TestScenarioId } from './types';
import { SYSLOG_LIMIT } from './persistence/keys';

export type LogEntry =
  | { kind: 'event'; seq: number; receivedAt: number; record: ArchiveRecord }
  | { kind: 'system'; seq: number; receivedAt: number; entry: SystemEntry };

/**
 * 事件条目由 Archive_Store 派生（重复事件不会产生条目，刷新后可完整重建）；
 * 排序：receivedAt 降序，相同时 seq 大者在前（Requirement 16.3、16.8）。
 */
export function buildLog(records: readonly ArchiveRecord[], system: readonly SystemEntry[]): LogEntry[] {
  const out: LogEntry[] = [
    ...records.map((r) => ({ kind: 'event' as const, seq: r.seq, receivedAt: r.receivedAt, record: r })),
    ...system.map((e) => ({ kind: 'system' as const, seq: e.seq, receivedAt: e.receivedAt, entry: e })),
  ];
  return out.sort((a, b) => (b.receivedAt !== a.receivedAt ? b.receivedAt - a.receivedAt : b.seq - a.seq));
}

export function trimSyslog(entries: readonly SystemEntry[]): SystemEntry[] {
  return entries.length > SYSLOG_LIMIT ? entries.slice(entries.length - SYSLOG_LIMIT) : [...entries];
}

const REASONS: readonly ParseErrorReason[] = [
  'invalid_json',
  'not_object',
  'missing',
  'wrong_type',
  'length_out_of_range',
  'not_iso8601_with_tz',
  'not_in_enum',
];
const TARGETS: readonly PersistTarget[] = ['archive', 'pending', 'queue', 'played'];
const SCENARIOS: readonly TestScenarioId[] = ['all_samples', 'focus_rejection'];

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/** 恢复系统条目时逐条校验，丢弃无效条目。 */
export function systemEntryFromJson(v: unknown): SystemEntry | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isCount(o['seq']) || typeof o['receivedAt'] !== 'number' || !Number.isFinite(o['receivedAt'])) return null;
  const base = { seq: o['seq'] as number, receivedAt: o['receivedAt'] as number };
  switch (o['kind']) {
    case 'unparseable':
      if (typeof o['rawPreview'] !== 'string' || typeof o['path'] !== 'string') return null;
      if (!REASONS.includes(o['reason'] as ParseErrorReason)) return null;
      if (o['source'] !== 'live' && o['source'] !== 'replay' && o['source'] !== 'test') return null;
      return {
        ...base,
        kind: 'unparseable',
        rawPreview: o['rawPreview'] as string,
        path: o['path'] as string,
        reason: o['reason'] as ParseErrorReason,
        source: o['source'],
      };
    case 'persist_failed':
      if (!TARGETS.includes(o['target'] as PersistTarget)) return null;
      return { ...base, kind: 'persist_failed', target: o['target'] as PersistTarget };
    case 'restore_dropped':
      if ((o['target'] !== 'queue' && o['target'] !== 'pending') || typeof o['eventId'] !== 'string') return null;
      return { ...base, kind: 'restore_dropped', target: o['target'], eventId: o['eventId'] as string };
    case 'replay_summary': {
      if (o['mode'] !== 'REPLAY' && o['mode'] !== 'TEST') return null;
      if (!isCount(o['emitted']) || !isCount(o['duplicateSkipped']) || !isCount(o['invalidSkipped'])) return null;
      const scenario = o['scenario'];
      if (scenario !== undefined && !SCENARIOS.includes(scenario as TestScenarioId)) return null;
      const e: SystemEntry = {
        ...base,
        kind: 'replay_summary',
        mode: o['mode'],
        emitted: o['emitted'] as number,
        duplicateSkipped: o['duplicateSkipped'] as number,
        invalidSkipped: o['invalidSkipped'] as number,
      };
      if (scenario !== undefined) e.scenario = scenario as TestScenarioId;
      return e;
    }
    default:
      return null;
  }
}
