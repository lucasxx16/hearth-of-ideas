import { parseIsoInstant } from '../contract/iso-time';
import type { ArchiveRecord, ArchiveScroll, ArtifactKey, DataSource, ResearchArtifact, Verdict } from '../types';

export interface ScrollFilter {
  verdict: Verdict | 'all';
  source: DataSource | 'all';
}

export type ScrollMark = 'burned' | 'awaiting' | 'none';

export function artifactKey(a: Pick<ResearchArtifact, 'run_id' | 'candidate_id'>): ArtifactKey {
  return `${a.run_id}\u0000${a.candidate_id}`;
}

function compareScrolls(a: ArchiveScroll, b: ArchiveScroll): number {
  const aa = a.record.event.artifact as ResearchArtifact;
  const ba = b.record.event.artifact as ResearchArtifact;
  const at = parseIsoInstant(aa.timestamp);
  const bt = parseIsoInstant(ba.timestamp);
  // 无法解析的 artifact 时间戳排在最后
  if (at === null && bt !== null) return 1;
  if (at !== null && bt === null) return -1;
  if (at !== null && bt !== null && at !== bt) return bt - at; // 从新到旧
  if (aa.run_id !== ba.run_id) return aa.run_id < ba.run_id ? -1 : 1;
  if (aa.candidate_id !== ba.candidate_id) return aa.candidate_id < ba.candidate_id ? -1 : 1;
  return 0;
}

/** 每个 Artifact_Key 恰好一个卷轴，展示该 key 下 seq 最大的记录（Requirement 15.1）。 */
export function listScrolls(records: readonly ArchiveRecord[]): ArchiveScroll[] {
  const groups = new Map<ArtifactKey, { record: ArchiveRecord; count: number }>();
  for (const r of records) {
    const a = r.event.artifact;
    if (!a) continue;
    const key = artifactKey(a);
    const g = groups.get(key);
    if (!g) groups.set(key, { record: r, count: 1 });
    else groups.set(key, { record: r.seq > g.record.seq ? r : g.record, count: g.count + 1 });
  }
  const scrolls: ArchiveScroll[] = [];
  for (const [key, g] of groups) scrolls.push({ key, record: g.record, recordCount: g.count });
  return scrolls.sort(compareScrolls);
}

export function scrollVerdict(s: ArchiveScroll): Verdict {
  return (s.record.event.artifact as ResearchArtifact).verdict;
}

/** verdict 与 Data_Source 条件取交集，判断依据都是展示记录（Requirement 15.3–15.5）。 */
export function filterScrolls(scrolls: readonly ArchiveScroll[], f: ScrollFilter): ArchiveScroll[] {
  return scrolls.filter(
    (s) =>
      (f.verdict === 'all' || scrollVerdict(s) === f.verdict) &&
      (f.source === 'all' || s.record.dataSource === f.source),
  );
}

/** 同一 Artifact_Key 的全部记录，按 seq 升序（Requirement 14.4）。 */
export function historyOf(records: readonly ArchiveRecord[], key: ArtifactKey): ArchiveRecord[] {
  return records
    .filter((r) => r.event.artifact && artifactKey(r.event.artifact) === key)
    .sort((a, b) => a.seq - b.seq);
}

/** 未演出 → 待播送；已演出且拒稿 → 已焚于壁炉；两者互斥（Requirement 15.6、15.7）。 */
export function scrollMark(scroll: ArchiveScroll, played: ReadonlySet<string>): ScrollMark {
  if (!played.has(scroll.record.event.event_id)) return 'awaiting';
  return scrollVerdict(scroll) === 'rejected' ? 'burned' : 'none';
}

/** 书架：verdict 为 accepted 且展示记录已演出（Requirement 14.11）。 */
export function shelfScrolls(scrolls: readonly ArchiveScroll[], played: ReadonlySet<string>): ArchiveScroll[] {
  return scrolls.filter((s) => scrollVerdict(s) === 'accepted' && played.has(s.record.event.event_id));
}

/** 书桌：展示记录已演出、seq 最大的卷轴；没有则为 null（Requirement 14.11）。 */
export function deskScroll(scrolls: readonly ArchiveScroll[], played: ReadonlySet<string>): ArchiveScroll | null {
  let best: ArchiveScroll | null = null;
  for (const s of scrolls) {
    if (!played.has(s.record.event.event_id)) continue;
    if (!best || s.record.seq > best.record.seq) best = s;
  }
  return best;
}
