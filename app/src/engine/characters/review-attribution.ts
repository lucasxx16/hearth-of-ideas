import type { ArchiveRecord } from '../types';

// Reserved optional wire metadata. Old snapshots and the current backend contract do not provide this.
function authorized(r: ArchiveRecord): boolean {
  const p = r.event.review_provenance;
  return !!p && p.provider === 'anthropic' && /^claude-[a-z0-9][a-z0-9.-]*$/.test(p.model)
    && p.simulated === (r.dataSource === 'test');
}

export function canStageClaude(r: ArchiveRecord, history: readonly ArchiveRecord[]): boolean {
  const p = r.event.review_provenance;
  const a = r.event.artifact;
  if (!a || !p || !r.event.type.startsWith('review.') || !authorized(r)) return false;
  let latest: ArchiveRecord | undefined;
  const seen = new Set<string>();
  const closed = new Set<string>();
  for (const h of history) {
    if (h.seq >= r.seq) break;
    const ha = h.event.artifact, hp = h.event.review_provenance;
    if (h.dataSource !== r.dataSource || !ha || ha.run_id !== a.run_id || ha.candidate_id !== a.candidate_id
      || !h.event.type.startsWith('review.')) continue;
    if (h.event.type === 'review.started') {
      if (!hp) { latest = h; continue; }
      if (seen.has(hp.attempt_id)) continue;
      seen.add(hp.attempt_id);
      latest = h;
    } else if (hp && latest?.event.review_provenance?.attempt_id === hp.attempt_id) {
      closed.add(hp.attempt_id);
    }
  }
  if (r.event.type === 'review.started') return !seen.has(p.attempt_id);
  const lp = latest?.event.review_provenance;
  return !!latest && !!lp && !closed.has(p.attempt_id) && authorized(latest)
    && lp.attempt_id === p.attempt_id && lp.model === p.model;
}
