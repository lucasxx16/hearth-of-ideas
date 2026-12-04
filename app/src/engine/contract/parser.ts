import {
  EVENT_TYPES,
  LICENSE_SOURCES,
  VERDICTS,
  type AgentEvent,
  type EventType,
  type LicenseSource,
  type ParseError,
  type ParseErrorReason,
  type ResearchArtifact,
  type Verdict,
} from '../types';
import { parseIsoInstant } from './iso-time';
import { sceneryPlatforms } from '../../rooftop/scenery';

export type ParseResult = { ok: true; event: AgentEvent } | { ok: false; error: ParseError };

export const RAW_PREVIEW_LIMIT = 2000;
export const EVENT_ID_MAX = 128;
export const MESSAGE_MAX = 2000;

class FieldError extends Error {
  constructor(
    readonly path: string,
    readonly reason: ParseErrorReason,
  ) {
    super(`${path}: ${reason}`);
  }
}

/** 原始数据的前 2000 个字符，供"无法解析"系统条目使用（Requirement 4.5）。 */
export function rawPreviewOf(raw: unknown): string {
  let text: string;
  if (typeof raw === 'string') {
    text = raw;
  } else {
    try {
      text = JSON.stringify(raw) ?? String(raw);
    } catch {
      text = String(raw);
    }
  }
  return text.slice(0, RAW_PREVIEW_LIMIT);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function requiredString(obj: Record<string, unknown>, key: string, path: string): string {
  const v = obj[key];
  if (v === undefined) throw new FieldError(path, 'missing');
  if (typeof v !== 'string') throw new FieldError(path, 'wrong_type');
  return v;
}

/** 可选字段：undefined 与 null 都按缺省处理（design："需求待同步调整"第 j 项）。 */
function optionalString(obj: Record<string, unknown>, key: string, path: string): string | undefined {
  const v = obj[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new FieldError(path, 'wrong_type');
  return v;
}

function inEnum<T extends string>(value: string, values: readonly T[], path: string): T {
  if (!(values as readonly string[]).includes(value)) throw new FieldError(path, 'not_in_enum');
  return value as T;
}

function parseArtifact(v: unknown): ResearchArtifact {
  if (!isPlainObject(v)) throw new FieldError('artifact', 'wrong_type');
  const run_id = requiredString(v, 'run_id', 'artifact.run_id');
  const candidate_id = requiredString(v, 'candidate_id', 'artifact.candidate_id');
  const title = requiredString(v, 'title', 'artifact.title');
  const summary = requiredString(v, 'summary', 'artifact.summary');
  const source_url = requiredString(v, 'source_url', 'artifact.source_url');
  const license_spdx = optionalString(v, 'license_spdx', 'artifact.license_spdx');
  const licenseSourceRaw = optionalString(v, 'license_source', 'artifact.license_source');
  const license_source =
    licenseSourceRaw === undefined
      ? undefined
      : inEnum<LicenseSource>(licenseSourceRaw, LICENSE_SOURCES, 'artifact.license_source');
  const compliance_note = optionalString(v, 'compliance_note', 'artifact.compliance_note');
  const verdict = inEnum<Verdict>(requiredString(v, 'verdict', 'artifact.verdict'), VERDICTS, 'artifact.verdict');
  const verdict_reason = requiredString(v, 'verdict_reason', 'artifact.verdict_reason');
  const timestamp = requiredString(v, 'timestamp', 'artifact.timestamp');
  const isReplay = v['is_replay'];
  if (isReplay === undefined) throw new FieldError('artifact.is_replay', 'missing');
  if (typeof isReplay !== 'boolean') throw new FieldError('artifact.is_replay', 'wrong_type');

  // 固定键顺序；缺省的可选字段不出现在对象上，契约外字段一律丢弃。
  const a: ResearchArtifact = {
    run_id,
    candidate_id,
    title,
    summary,
    source_url,
    verdict,
    verdict_reason,
    timestamp,
    is_replay: isReplay,
  };
  if (license_spdx !== undefined) a.license_spdx = license_spdx;
  if (license_source !== undefined) a.license_source = license_source;
  if (compliance_note !== undefined) a.compliance_note = compliance_note;
  return a;
}

function parseObject(obj: Record<string, unknown>): AgentEvent {
  const event_id = requiredString(obj, 'event_id', 'event_id');
  if (event_id.length < 1 || event_id.length > EVENT_ID_MAX) {
    throw new FieldError('event_id', 'length_out_of_range');
  }
  const type = inEnum<EventType>(requiredString(obj, 'type', 'type'), EVENT_TYPES, 'type');
  const timestamp = requiredString(obj, 'timestamp', 'timestamp');
  if (parseIsoInstant(timestamp) === null) throw new FieldError('timestamp', 'not_iso8601_with_tz');
  const message = optionalString(obj, 'message', 'message');
  if (message !== undefined && message.length > MESSAGE_MAX) {
    throw new FieldError('message', 'length_out_of_range');
  }
  const artifactRaw = obj['artifact'];
  const artifact = artifactRaw === undefined || artifactRaw === null ? undefined : parseArtifact(artifactRaw);

  const e: AgentEvent = { event_id, type, timestamp };
  if (type === 'research.started') {
    const selected = sceneryPlatforms(obj['research_platforms']);
    if (selected.length) e.research_platforms = selected;
  }
  if (artifact !== undefined) e.artifact = artifact;
  if (message !== undefined) e.message = message;
  // Incomplete optional attribution must never suppress the underlying penguin outcome.
  const p = obj['review_provenance'];
  if (isPlainObject(p) && typeof p.attempt_id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(p.attempt_id)
    && typeof p.provider === 'string' && /^[a-z0-9-]{1,64}$/.test(p.provider)
    && typeof p.model === 'string' && /^[a-z0-9.-]{1,128}$/.test(p.model)
    && (p.simulated === undefined || typeof p.simulated === 'boolean')) {
    e.review_provenance = { attempt_id: p.attempt_id, provider: p.provider, model: p.model, simulated: p.simulated === true };
  }
  return e;
}

/** raw 可以是 JSON 字符串或已解析的值。只要有一个字段不合法就整体报错，不生成部分填充的事件。 */
export function parseAgentEvent(raw: unknown): ParseResult {
  const rawPreview = rawPreviewOf(raw);
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, error: { path: '$', reason: 'invalid_json', rawPreview } };
    }
  }
  if (!isPlainObject(value)) {
    return { ok: false, error: { path: '$', reason: 'not_object', rawPreview } };
  }
  try {
    return { ok: true, event: parseObject(value) };
  } catch (err) {
    if (err instanceof FieldError) {
      return { ok: false, error: { path: err.path, reason: err.reason, rawPreview } };
    }
    throw err;
  }
}
