import type { AgentEvent, ResearchArtifact } from '../types';

function canonicalArtifact(a: ResearchArtifact): Record<string, unknown> {
  const out: Record<string, unknown> = {
    run_id: a.run_id,
    candidate_id: a.candidate_id,
    title: a.title,
    summary: a.summary,
    source_url: a.source_url,
  };
  if (a.license_spdx !== undefined) out['license_spdx'] = a.license_spdx;
  if (a.license_source !== undefined) out['license_source'] = a.license_source;
  if (a.compliance_note !== undefined) out['compliance_note'] = a.compliance_note;
  out['verdict'] = a.verdict;
  out['verdict_reason'] = a.verdict_reason;
  out['timestamp'] = a.timestamp;
  out['is_replay'] = a.is_replay;
  return out;
}

/** 固定键顺序的规范 JSON 对象；缺省的可选字段不输出（不输出 ""、null 或默认值）。 */
export function toCanonicalJson(event: AgentEvent): Record<string, unknown> {
  const out: Record<string, unknown> = { event_id: event.event_id, type: event.type };
  if (event.artifact !== undefined) out['artifact'] = canonicalArtifact(event.artifact);
  if (event.message !== undefined) out['message'] = event.message;
  if (event.review_provenance) out['review_provenance'] = { ...event.review_provenance };
  if (event.research_platforms?.length) out['research_platforms'] = [...event.research_platforms];
  out['timestamp'] = event.timestamp;
  return out;
}

export function printAgentEvent(event: AgentEvent): string {
  return JSON.stringify(toCanonicalJson(event));
}
