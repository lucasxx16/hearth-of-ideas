import type { ArchiveRecord, PendingEntry, QueueEntry } from './types';

/**
 * 专注期静默缓冲。只有 Chimney_Spark 提示有货（Requirement 11.2、11.3）。
 * release 按 seq 升序取出未演出、未在队列中且不重复的事件，第一条带 introBefore（Requirement 11.6、11.9）。
 */
export class PendingBatch {
  private list: PendingEntry[] = [];

  get entries(): readonly PendingEntry[] {
    return this.list;
  }

  has(eventId: string): boolean {
    return this.list.some((e) => e.eventId === eventId);
  }

  append(record: ArchiveRecord): void {
    if (this.has(record.event.event_id)) return;
    this.list = [...this.list, { eventId: record.event.event_id, record }];
  }

  restore(entries: readonly PendingEntry[], played: ReadonlySet<string>): void {
    const seen = new Set<string>();
    this.list = [...entries]
      .sort((a, b) => a.record.seq - b.record.seq)
      .filter((e) => {
        if (played.has(e.eventId) || seen.has(e.eventId)) return false;
        seen.add(e.eventId);
        return true;
      });
  }

  release(played: ReadonlySet<string>, queued: ReadonlySet<string>): QueueEntry[] {
    const seen = new Set<string>();
    const out: QueueEntry[] = [];
    for (const e of [...this.list].sort((a, b) => a.record.seq - b.record.seq)) {
      if (played.has(e.eventId) || queued.has(e.eventId) || seen.has(e.eventId)) continue;
      seen.add(e.eventId);
      out.push({ eventId: e.eventId, record: e.record, introBefore: out.length === 0 });
    }
    this.list = [];
    return out;
  }
}
