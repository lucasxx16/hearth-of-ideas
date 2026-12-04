import { artifactKey, historyOf } from '../archive/archive-query';
import type { ArchiveRecord, DataSource, DowngradeReason, EventType, Verdict } from '../types';
import { licenseBadge, licenseSourceLabelKey, type LicenseBadgeView } from './license-badge';
import { classifySourceUrl, type UrlDisplay } from './source-url';

export type FieldDisplay = { kind: 'raw'; text: string } | { kind: 'not_provided' };

/** 缺失、null、非字符串或 trim 后为空 → 未提供；否则原文（不截断、不翻译）。 */
export function displayField(value: unknown): FieldDisplay {
  if (typeof value !== 'string' || value.trim() === '') return { kind: 'not_provided' };
  return { kind: 'raw', text: value };
}

export const PROVENANCE_FIELDS = [
  'run_id',
  'candidate_id',
  'title',
  'summary',
  'source_url',
  'license_spdx',
  'license_source',
  'compliance_note',
  'verdict',
  'verdict_reason',
  'timestamp',
  'data_source',
] as const;
export type ProvenanceFieldId = (typeof PROVENANCE_FIELDS)[number];

export type ProvenanceFieldValue =
  | { field: 'source_url'; display: UrlDisplay }
  | { field: 'license_source'; labelKey: string | null }
  | { field: 'verdict'; verdict: Verdict }
  | { field: 'data_source'; source: DataSource }
  | { field: Exclude<ProvenanceFieldId, 'source_url' | 'license_source' | 'verdict' | 'data_source'>; display: FieldDisplay };

export interface ProvenanceHistoryItem {
  eventId: string;
  type: EventType;
  timestamp: string;
  dataSource: DataSource;
  seq: number;
}

export interface ProvenanceView {
  eventId: string;
  fields: readonly ProvenanceFieldValue[];
  badge: LicenseBadgeView;
  history: readonly ProvenanceHistoryItem[];
  downgrade?: DowngradeReason;
  dataSource: DataSource;
}

/** 只接受带 artifact 的记录；12 个字段项全部来自该记录本身（Requirement 14.3、14.8）。 */
export function toProvenanceView(record: ArchiveRecord, all: readonly ArchiveRecord[]): ProvenanceView | null {
  const a = record.event.artifact;
  if (!a) return null;
  const fields: ProvenanceFieldValue[] = [
    { field: 'run_id', display: displayField(a.run_id) },
    { field: 'candidate_id', display: displayField(a.candidate_id) },
    { field: 'title', display: displayField(a.title) },
    { field: 'summary', display: displayField(a.summary) },
    { field: 'source_url', display: classifySourceUrl(a.source_url) },
    { field: 'license_spdx', display: displayField(a.license_spdx) },
    { field: 'license_source', labelKey: licenseSourceLabelKey(a.license_source) },
    { field: 'compliance_note', display: displayField(a.compliance_note) },
    { field: 'verdict', verdict: a.verdict },
    { field: 'verdict_reason', display: displayField(a.verdict_reason) },
    { field: 'timestamp', display: displayField(a.timestamp) },
    { field: 'data_source', source: record.dataSource },
  ];
  const history = historyOf(all, artifactKey(a)).map((r) => ({
    eventId: r.event.event_id,
    type: r.event.type,
    timestamp: r.event.timestamp,
    dataSource: r.dataSource,
    seq: r.seq,
  }));
  const view: ProvenanceView = {
    eventId: record.event.event_id,
    fields,
    badge: licenseBadge(a.license_spdx, a.license_source),
    history,
    dataSource: record.dataSource,
  };
  if (record.downgrade) view.downgrade = record.downgrade;
  return view;
}
