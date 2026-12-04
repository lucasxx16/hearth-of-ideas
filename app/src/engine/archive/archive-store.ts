import type { ArchiveRecord } from '../types';
import { freezeRecord } from './record-json';

/**
 * 只追加的档案存储。没有更新或删除接口：Burn_Effect 与任何错误路径都不会改动已有记录
 *（Requirement 8.5、8.7）。
 */
export class ArchiveStore {
  private records: ArchiveRecord[] = [];
  private readonly byId = new Map<string, ArchiveRecord>();

  has(eventId: string): boolean {
    return this.byId.has(eventId);
  }

  get(eventId: string): ArchiveRecord | undefined {
    return this.byId.get(eventId);
  }

  append(record: ArchiveRecord): ArchiveRecord {
    if (this.byId.has(record.event.event_id)) {
      throw new Error(`duplicate event_id ${record.event.event_id}`);
    }
    const frozen = freezeRecord(record);
    this.records = [...this.records, frozen];
    this.byId.set(frozen.event.event_id, frozen);
    return frozen;
  }

  /** 按接收顺序（seq 升序）恢复；同一 event_id 只保留第一条。返回因重复被丢弃的数量。 */
  restore(records: readonly ArchiveRecord[]): number {
    const sorted = [...records].sort((a, b) => a.seq - b.seq);
    let dropped = 0;
    for (const r of sorted) {
      if (this.byId.has(r.event.event_id)) {
        dropped += 1;
        continue;
      }
      const frozen = freezeRecord(r);
      this.records.push(frozen);
      this.byId.set(frozen.event.event_id, frozen);
    }
    this.records = [...this.records];
    return dropped;
  }

  /** 返回不可变快照（每次追加生成新数组，便于 React 订阅比较）。 */
  all(): readonly ArchiveRecord[] {
    return this.records;
  }
}
