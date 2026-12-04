import { parseAgentEvent } from '../contract/parser';
import { toCanonicalJson } from '../contract/printer';
import { DATA_SOURCES, type ArchiveRecord, type DataSource } from '../types';

export interface ArchiveRecordJson {
  seq: number;
  receivedAt: number;
  dataSource: DataSource;
  origin?: 'pytorch';
  downgrade?: 'replay_missing_source_url';
  event: Record<string, unknown>;
}

export function recordToJson(r: ArchiveRecord): ArchiveRecordJson {
  const out: ArchiveRecordJson = {
    seq: r.seq,
    receivedAt: r.receivedAt,
    dataSource: r.dataSource,
    event: toCanonicalJson(r.event),
  };
  if (r.origin) out.origin=r.origin;
  if (r.downgrade) out.downgrade = r.downgrade;
  return out;
}

/** 深度冻结，保证 Archive_Record 写入后不再修改（Requirement 8.7）。 */
export function freezeRecord(r: ArchiveRecord): ArchiveRecord {
  if (r.event.artifact) Object.freeze(r.event.artifact);
  if (r.event.review_provenance) Object.freeze(r.event.review_provenance);
  Object.freeze(r.event);
  return Object.freeze(r);
}

/** 逐条校验：事件重新经 Event_Parser 校验，seq、receivedAt、dataSource 也必须合法。 */
export function recordFromJson(v: unknown): ArchiveRecord | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const seq = o['seq'];
  const receivedAt = o['receivedAt'];
  const dataSource = o['dataSource'];
  const downgrade = o['downgrade'];
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return null;
  if (typeof receivedAt !== 'number' || !Number.isFinite(receivedAt)) return null;
  if (typeof dataSource !== 'string' || !(DATA_SOURCES as readonly string[]).includes(dataSource)) return null;
  if (downgrade !== undefined && downgrade !== 'replay_missing_source_url') return null;
  const parsed = parseAgentEvent(o['event']);
  if (!parsed.ok) return null;
  const record: ArchiveRecord = { seq, receivedAt, dataSource: dataSource as DataSource, event: parsed.event };
  if (dataSource==='live'&&o['origin']==='pytorch'&&parsed.event.event_id.startsWith('pytorch:'))record.origin='pytorch';
  if (downgrade) record.downgrade = downgrade;
  return freezeRecord(record);
}
