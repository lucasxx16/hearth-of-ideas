import type { AgentEvent, DataSource, DowngradeReason, IngestOutcome } from '../types';

export interface AdapterSink {
  ingestRaw(raw: unknown, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
  ingestParsed(event: AgentEvent, source: DataSource, opts?: { downgrade?: DowngradeReason }): IngestOutcome;
}

export interface DatasetCounts {
  emitted: number;
  duplicateSkipped: number;
  invalidSkipped: number;
}

export function countOutcome(counts: DatasetCounts, outcome: IngestOutcome): void {
  if (outcome.kind === 'unparseable') {
    counts.invalidSkipped += 1;
    return;
  }
  counts.emitted += 1;
  if (outcome.kind === 'duplicate') counts.duplicateSkipped += 1;
}
