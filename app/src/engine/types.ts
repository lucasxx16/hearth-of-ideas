// 引擎共享类型。engine/ 不依赖 React 与 DOM（design：依赖规则）。

export const EVENT_TYPES = [
  'research.started',
  'research.progress',
  'research.completed',
  'research.failed',
  'research.empty',
  'research.blocked',
  'research.unknown',
  'review.started',
  'review.accepted',
  'review.rejected',
  'review.revision_requested',
  'review.blocked',
  'compliance.warning',
  'compliance.clear',
  'compliance.unknown',
  'system.disconnected',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const VERDICTS = [
  'accepted',
  'rejected',
  'revision_requested',
  'blocked',
  'pending',
  'empty',
  'unknown',
] as const;
export type Verdict = (typeof VERDICTS)[number];

export const LICENSE_SOURCES = ['github_api', 'license_file', 'none', 'unknown'] as const;
export type LicenseSource = (typeof LICENSE_SOURCES)[number];

export const DATA_SOURCES = ['live', 'replay', 'test'] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

/** 顶部连接模式。connection.mode 可为 null，表示 IDLE · No source（不是 Data_Source）。 */
export type ConnectionMode = 'LIVE' | 'REPLAY' | 'TEST';

export interface ResearchArtifact {
  run_id: string;
  candidate_id: string;
  title: string;
  summary: string;
  /** 允许空字符串 */
  source_url: string;
  license_spdx?: string;
  license_source?: LicenseSource;
  compliance_note?: string;
  verdict: Verdict;
  verdict_reason: string;
  timestamp: string;
  /** 保留原值，但不参与 Data_Source 判定（Requirement 5.4） */
  is_replay: boolean;
}

export interface ReviewProvenance {
  attempt_id: string;
  provider: string;
  model: string;
  simulated: boolean;
}

export interface AgentEvent {
  /** Optional selected research platforms, visual only. Never source evidence. */
  research_platforms?: readonly import('../rooftop/scenery').SceneryPlatform[];
  review_provenance?: ReviewProvenance;
  event_id: string;
  type: EventType;
  artifact?: ResearchArtifact;
  message?: string;
  timestamp: string;
}

export type DowngradeReason = 'replay_missing_source_url';

/** Archive_Store 中的单条记录，创建后冻结，不再修改。 */
export interface ArchiveRecord {
  /** 全局接收序号（与系统条目共用计数器） */
  seq: number;
  /** 接收时刻 epoch 毫秒 */
  receivedAt: number;
  dataSource: DataSource;
  origin?: 'pytorch';
  downgrade?: DowngradeReason;
  event: AgentEvent;
}

export type ArtifactKey = string;

export interface ArchiveScroll {
  key: ArtifactKey;
  /** 该 Artifact_Key 下 seq 最大的记录 */
  record: ArchiveRecord;
  recordCount: number;
}

export interface PendingEntry {
  eventId: string;
  record: ArchiveRecord;
}

export interface QueueEntry {
  eventId: string;
  record: ArchiveRecord;
  /** 缓冲释放后的第一条：先播放小肥鱼烟囱入场 */
  introBefore: boolean;
  /** 小肥鱼从屋顶钻烟囱回来：本条演出以主厅倒栽葱返场开头（rooftop-run-chimney-return） */
  returnBefore?: ExcursionReturnKind;
  /** Other completed-research records presented in this single focus delivery. */
  deliveredTogether?: readonly string[];
  deliveryKind?: 'pytorch'|'mixed';
}

/** 返程类型：正常返程走回家路线；中断返程由 🗿 演出（只在研究确实中断时）。 */
export type ExcursionReturnKind = 'normal' | 'interrupted';

/**
 * 小肥鱼出门（research.started 演出完成后）到返场演出开始前的状态。不持久化。
 * out：在屋顶上；homing：结束事件已到队首，屋顶正在演回家，主厅演出尚未开始。
 */
export interface ExcursionState {
  theme?: import('../rooftop/scenery').RooftopTheme;
  /** 每次出门递增，供渲染层区分 */
  id: number;
  /** 让她出门的那条 research.started 的 Data_Source */
  source: DataSource;
  runId?: string;
  startedAt: number;
  phase: 'out' | 'homing';
  homing?: {
    eventId: string;
    eventType: EventType;
    kind: ExcursionReturnKind;
    source: DataSource;
    since: number;
    deadlineAt: number;
  };
}

export type PomodoroMode = 'focus' | 'short_break' | 'long_break' | 'idle';
export interface PomodoroState {
  mode: PomodoroMode;
  /** idle 没有 endsAt */
  endsAt?: number;
}

export type ParseErrorReason =
  | 'invalid_json'
  | 'not_object'
  | 'missing'
  | 'wrong_type'
  | 'length_out_of_range'
  | 'not_iso8601_with_tz'
  | 'not_in_enum';

export interface ParseError {
  /** 出错字段，如 'event_id'、'artifact.verdict'；JSON 整体非法时为 '$' */
  path: string;
  reason: ParseErrorReason;
  /** 原始数据前 2000 个字符 */
  rawPreview: string;
}

export type TestScenarioId =
  | 'all_samples'
  | 'focus_rejection'
  | 'rooftop_return'
  | 'rooftop_empty'
  | 'rooftop_interrupted';

export type PersistTarget = 'archive' | 'pending' | 'queue' | 'played';

export type SystemEntry =
  | {
      seq: number;
      receivedAt: number;
      kind: 'unparseable';
      rawPreview: string;
      path: string;
      reason: ParseErrorReason;
      source: DataSource;
    }
  | { seq: number; receivedAt: number; kind: 'persist_failed'; target: PersistTarget }
  | {
      seq: number;
      receivedAt: number;
      kind: 'restore_dropped';
      target: 'queue' | 'pending';
      eventId: string;
    }
  | {
      seq: number;
      receivedAt: number;
      kind: 'replay_summary';
      mode: 'REPLAY' | 'TEST';
      scenario?: TestScenarioId;
      emitted: number;
      duplicateSkipped: number;
      invalidSkipped: number;
    };

export type LiveStatus = 'off' | 'connecting' | 'connected' | 'disconnected';
export interface LiveState {
  status: LiveStatus;
  /** Disconnected 期间是否有一次重连正在进行（"断线"与"重连中"） */
  attemptInFlight: boolean;
  failureIndex: number;
  nextRetryAt?: number;
}

export type StatusNoticeKind =
  | 'no_replay_snapshot'
  | 'archive_persist_failed'
  | 'storage_unavailable'
  | 'archive_partial_restore'
  | 'replay_summary';

export interface StatusNotice {
  kind: StatusNoticeKind;
  at: number;
  params?: Record<string, number | string>;
}

export type SceneId = 'main' | 'archive';
export interface SceneState {
  scene: SceneId;
  /** durationMs 由引擎配置决定，渲染层按它播放镜头关键帧 */
  transition: null | { from: SceneId; to: SceneId; startedAt: number; durationMs: number };
}

export type IngestOutcome =
  | { kind: 'stored'; record: ArchiveRecord; routedTo: 'pending' | 'queue' | 'record_only' }
  | { kind: 'duplicate'; eventId: string }
  | { kind: 'unparseable'; error: ParseError };

export interface ReplayRunResult {
  kind: 'done';
  emitted: number;
  duplicateSkipped: number;
  invalidSkipped: number;
}
