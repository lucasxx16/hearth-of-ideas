import type { ArchiveRecord } from '../types';
import type { KeyValueStorage } from '../ports';

/**
 * Hearth-owned task trail. Append-only, local, and never a copy of an agent
 * transcript. Modeled on the donor archive semantics: source+run+mode identify
 * a task, eventId deduplicates within it, checkpoint restore creates a new
 * LOCAL draft, and Undo appends compensating records.
 */

export const TASK_MODES = ['TEST', 'LIVE', 'REPLAY', 'LOCAL'] as const;
export type TaskMode = (typeof TASK_MODES)[number];
export const TASK_STAGES = ['started', 'progress', 'needs_input', 'resumed', 'completed', 'failed'] as const;
export type TaskTraceStage = (typeof TASK_STAGES)[number];
export type TaskStage = TaskTraceStage | 'created' | 'draft';
export const TASK_EVENT_KINDS = ['created', 'restored', 'trace', 'note', 'checkpoint', 'edit', 'undo'] as const;
export type TaskEventKind = (typeof TASK_EVENT_KINDS)[number];
export type TaskShelf = 'working' | 'archived' | 'later';
export type EditableField = 'title' | 'shelf' | 'pinned' | 'reminder';

export interface TaskOrigin {
  taskId: string;
  checkpoint: number;
  label: string;
  basedOn: number;
  source: string;
  run: string;
  mode: TaskMode;
  stage?: TaskStage;
}
export interface TaskWorking { summary: string; nextStep: string }
export interface TaskEvent {
  seq: number;
  kind: TaskEventKind;
  at: string;
  data: Record<string, unknown>;
}
export interface TaskRecord {
  id: string;
  source: string;
  run: string;
  mode: TaskMode;
  events: TaskEvent[];
}
export interface TaskCheckpoint {
  seq: number;
  at: string;
  label: string;
  summary: string;
  nextStep: string;
  basedOn: number;
  titleAtSave: string;
  stageAtSave: TaskStage;
}
export interface UndoTarget { seq: number; field: EditableField; from: unknown; to: unknown }
export interface TaskState {
  id: string;
  source: string;
  run: string;
  mode: TaskMode;
  title: string;
  shelf: TaskShelf;
  pinned: boolean;
  stage: TaskStage;
  origin?: TaskOrigin;
  working?: TaskWorking;
  checkpoints: TaskCheckpoint[];
  revision: number;
  updatedAt: string;
  undo: UndoTarget | null;
}
export interface TaskView extends TaskState { events: TaskEvent[] }
export interface IngestInput {
  source: string;
  run: string;
  mode: Exclude<TaskMode, 'LOCAL'>;
  eventId: string;
  stage: TaskStage;
  summary: string;
  title?: string;
  at?: string;
}
export type ArchiveFaultCode =
  | 'invalid_fields' | 'invalid_text' | 'invalid_id' | 'invalid_revision' | 'invalid_trace'
  | 'task_missing' | 'incomplete_store' | 'stale_task' | 'event_conflict' | 'checkpoint_missing'
  | 'not_reversible' | 'invalid_shelf' | 'invalid_pin' | 'invalid_reminder' | 'undo_unavailable';
export class TaskArchiveFault extends Error {
  readonly code: ArchiveFaultCode;
  constructor(code: ArchiveFaultCode) { super(code); this.code = code; }
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
const MAX_EVENTS = 5000;
const MAX_TASKS = 500;
const STORAGE_KEY = 'hearth.v1.taskArchive';
const nowIso = () => new Date().toISOString();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function safeKey(value: unknown): string {
  if (typeof value !== 'string' || !KEY_PATTERN.test(value)) throw new TaskArchiveFault('invalid_id');
  return value;
}
function safeText(value: unknown, max: number, allowEmpty = false): string {
  if (typeof value !== 'string' || value.length > max || value.includes('\u0000')) throw new TaskArchiveFault('invalid_text');
  if (!allowEmpty && !value.trim()) throw new TaskArchiveFault('invalid_text');
  return value.trim();
}
function safeRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) throw new TaskArchiveFault('invalid_revision');
  return value;
}
function safeTraceStage(value: unknown): TaskTraceStage {
  if (typeof value !== 'string' || !(TASK_STAGES as readonly string[]).includes(value)) throw new TaskArchiveFault('invalid_trace');
  return value as TaskTraceStage;
}
function safeStage(value: unknown): TaskStage {
  if (value === 'created' || value === 'draft') return value;
  return safeTraceStage(value);
}
function safeMode(value: unknown, allowLocal: boolean): TaskMode {
  if (typeof value !== 'string' || !(TASK_MODES as readonly string[]).includes(value)) throw new TaskArchiveFault('invalid_trace');
  if (!allowLocal && value === 'LOCAL') throw new TaskArchiveFault('invalid_trace');
  return value as TaskMode;
}
function randomId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}${uuid.replace(/-/g, '')}`;
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function replayTask(record: TaskRecord): TaskState {
  const events = [...record.events].sort((a, b) => a.seq - b.seq);
  const first = events[0];
  if (!first) throw new TaskArchiveFault('incomplete_store');
  const head = first.data;
  const title = typeof head.title === 'string' ? head.title : record.run;
  const state: TaskState = {
    id: record.id,
    source: record.source,
    run: record.run,
    mode: record.mode,
    title,
    shelf: 'working',
    pinned: false,
    stage: first.kind === 'restored' ? 'draft' : 'created',
    origin: isObject(head.origin) ? head.origin as unknown as TaskOrigin : undefined,
    working: isObject(head.working) ? head.working as unknown as TaskWorking : undefined,
    checkpoints: [],
    revision: events[events.length - 1].seq,
    updatedAt: events[events.length - 1].at,
    undo: null,
  };
  const undo: UndoTarget[] = [];
  for (const event of events.slice(1)) {
    const data = event.data;
    if (event.kind === 'trace' && typeof data.stage === 'string') state.stage = safeTraceStage(data.stage);
    if (event.kind === 'note' && (state.stage === 'created' || state.stage === 'draft')) {
      state.stage = 'progress';
    }
    if (event.kind === 'checkpoint') {
      const checkpoint: TaskCheckpoint = {
        seq: event.seq,
        at: event.at,
        label: String(data.label ?? ''),
        summary: String(data.summary ?? ''),
        nextStep: String(data.nextStep ?? ''),
        basedOn: Number(data.basedOn ?? 0),
        titleAtSave: String(data.titleAtSave ?? state.title),
        stageAtSave: safeStage(data.stageAtSave ?? 'progress'),
      };
      state.checkpoints.push(checkpoint);
      state.working = { summary: checkpoint.summary, nextStep: checkpoint.nextStep };
    }
    if (event.kind === 'edit' && typeof data.field === 'string') {
      const field = data.field as EditableField;
      if (field === 'title' && typeof data.to === 'string') state.title = data.to;
      if (field === 'shelf' && (data.to === 'working' || data.to === 'archived' || data.to === 'later')) state.shelf = data.to;
      if (field === 'pinned' && typeof data.to === 'boolean') state.pinned = data.to;
      if (field === 'reminder' && (data.to === 'active' || data.to === 'later')) state.shelf = data.to === 'later' ? 'later' : 'working';
      undo.push({ seq: event.seq, field, from: data.from, to: data.to });
    }
    if (event.kind === 'undo' && typeof data.field === 'string') {
      const field = data.field as EditableField;
      if (field === 'title' && typeof data.to === 'string') state.title = data.to;
      if (field === 'shelf' && (data.to === 'working' || data.to === 'archived' || data.to === 'later')) state.shelf = data.to;
      if (field === 'pinned' && typeof data.to === 'boolean') state.pinned = data.to;
      if (field === 'reminder' && (data.to === 'active' || data.to === 'later')) state.shelf = data.to === 'later' ? 'later' : 'working';
      undo.pop();
    }
  }
  state.undo = undo.length ? undo[undo.length - 1] : null;
  return state;
}

interface Snapshot { schema: 1; lastSeq: number; tasks: TaskRecord[] }

export class TaskArchive {
  private records = new Map<string, TaskRecord>();
  private lastSeq = 0;
  private writable = true;

  constructor(
    private readonly storage: KeyValueStorage | null,
    private readonly key: string = STORAGE_KEY,
    private readonly clock: () => string = nowIso,
  ) {
    this.load();
  }

  private load() {
    if (!this.storage) return;
    let parsed: unknown;
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return;
      parsed = JSON.parse(raw);
    } catch {
      this.writable = false;
      return;
    }
    if (!isObject(parsed) || parsed.schema !== 1 || !Array.isArray(parsed.tasks)) {
      this.writable = false;
      return;
    }
    const seen = new Set<string>();
    const identities = new Set<string>();
    for (const item of parsed.tasks.slice(0, MAX_TASKS)) {
      if (!isObject(item) || typeof item.id !== 'string' || !KEY_PATTERN.test(item.id)) continue;
      if (typeof item.source !== 'string' || typeof item.run !== 'string' || !Array.isArray(item.events)) continue;
      let mode: TaskMode;
      try { mode = safeMode(item.mode, true); } catch { continue; }
      if (seen.has(item.id)) continue;
      const identity = `${item.source}\u0000${item.run}\u0000${mode}`;
      if (identities.has(identity)) continue;
      const events: TaskEvent[] = [];
      let last = 0;
      for (const raw of item.events.slice(0, MAX_EVENTS)) {
        if (!isObject(raw) || typeof raw.seq !== 'number' || !Number.isInteger(raw.seq) || raw.seq <= last) continue;
        if (typeof raw.kind !== 'string' || !(TASK_EVENT_KINDS as readonly string[]).includes(raw.kind)) continue;
        if (typeof raw.at !== 'string' || !isObject(raw.data)) continue;
        events.push({ seq: raw.seq, kind: raw.kind as TaskEventKind, at: raw.at, data: clone(raw.data) });
        last = raw.seq;
      }
      if (!events.length) continue;
      seen.add(item.id);
      identities.add(identity);
      this.records.set(item.id, { id: item.id, source: item.source, run: item.run, mode, events });
      this.lastSeq = Math.max(this.lastSeq, ...events.map((e) => e.seq));
    }
    if (typeof parsed.lastSeq === 'number' && Number.isInteger(parsed.lastSeq)) {
      this.lastSeq = Math.max(this.lastSeq, parsed.lastSeq);
    }
  }

  private persist() {
    if (!this.storage || !this.writable) return;
    const snapshot: Snapshot = { schema: 1, lastSeq: this.lastSeq, tasks: [...this.records.values()] };
    try {
      this.storage.setItem(this.key, JSON.stringify(snapshot));
    } catch {
      this.writable = false;
    }
  }

  private nextSeq(): number { this.lastSeq += 1; return this.lastSeq; }
  private record(id: string): TaskRecord {
    const found = this.records.get(id);
    if (!found) throw new TaskArchiveFault('task_missing');
    return found;
  }
  private state(id: string): TaskState { return replayTask(this.record(id)); }
  private append(id: string, kind: TaskEventKind, data: Record<string, unknown>, at?: string): number {
    const record = this.record(id);
    if (record.events.length >= MAX_EVENTS) throw new TaskArchiveFault('invalid_trace');
    const seq = this.nextSeq();
    record.events.push({ seq, kind, at: at ?? this.clock(), data: clone(data) });
    this.persist();
    return seq;
  }
  private create(source: string, run: string, mode: TaskMode, title: string, restored?: { origin: TaskOrigin; working: TaskWorking }, at?: string): string {
    const id = randomId('task-');
    const data: Record<string, unknown> = { title, ...(restored ?? {}) };
    this.records.set(id, { id, source, run, mode, events: [] });
    this.append(id, restored ? 'restored' : 'created', data, at);
    return id;
  }
  private check(state: TaskState, revision: unknown) {
    if (state.revision !== safeRevision(revision)) throw new TaskArchiveFault('stale_task');
  }
  private find(source: string, run: string, mode: TaskMode): TaskRecord | undefined {
    return [...this.records.values()].find((r) => r.source === source && r.run === run && r.mode === mode);
  }

  list(): TaskState[] {
    return [...this.records.values()].map((r) => replayTask(r))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.revision - a.revision)
      .map((state) => { const copy = clone(state); copy.checkpoints = []; copy.working = undefined; copy.undo = null; return copy; });
  }

  view(id: string): TaskView {
    const record = this.record(safeKey(id));
    return { ...clone(replayTask(record)), events: clone(record.events) };
  }

  ingest(input: IngestInput): { id: string; duplicate: boolean } {
    const source = safeKey(input.source);
    const run = safeKey(input.run);
    const mode = safeMode(input.mode, false);
    const eventId = safeKey(input.eventId);
    const stage = safeTraceStage(input.stage);
    const summary = safeText(input.summary, 600);
    const body: Record<string, unknown> = { stage, summary, eventId };
    if (input.title !== undefined) body.sourceTitle = safeText(input.title, 90);
    const existing = this.find(source, run, mode);
    const id = existing?.id ?? this.create(source, run, mode, typeof body.sourceTitle === 'string' ? body.sourceTitle : run, undefined, input.at);
    const prior = this.record(id).events.find((e) => e.kind === 'trace' && e.data.eventId === eventId);
    if (prior) {
      if (JSON.stringify(prior.data) !== JSON.stringify(body)) throw new TaskArchiveFault('event_conflict');
      return { id, duplicate: true };
    }
    this.append(id, 'trace', body, input.at);
    return { id, duplicate: false };
  }

  ensureLocal(source: string, run: string, title: string): string {
    const safeSource = safeKey(source);
    const safeRun = safeKey(run);
    const safeTitle = safeText(title, 90);
    const existing = this.find(safeSource, safeRun, 'LOCAL');
    if (existing) return existing.id;
    return this.create(safeSource, safeRun, 'LOCAL', safeTitle);
  }

  createLocal(title: string): string {
    return this.create('hearth', randomId('local-'), 'LOCAL', safeText(title, 90));
  }

  note(id: string, revision: unknown, summary: unknown): number {
    const state = this.state(id);
    this.check(state, revision);
    return this.append(id, 'note', { summary: safeText(summary, 600) });
  }

  checkpoint(id: string, revision: unknown, label: unknown, summary: unknown, nextStep: unknown): number {
    const state = this.state(id);
    this.check(state, revision);
    const body = {
      label: safeText(label, 60),
      summary: safeText(summary, 1200),
      nextStep: safeText(nextStep, 600, true),
      basedOn: state.revision,
      titleAtSave: state.title,
      stageAtSave: state.stage,
    };
    return this.append(id, 'checkpoint', body);
  }

  restore(id: string, revision: unknown, checkpoint: unknown): string {
    const state = this.state(id);
    this.check(state, revision);
    const seq = safeRevision(checkpoint);
    const saved = state.checkpoints.find((c) => c.seq === seq);
    if (!saved) throw new TaskArchiveFault('checkpoint_missing');
    const origin: TaskOrigin = {
      taskId: id, checkpoint: seq, label: saved.label, basedOn: saved.basedOn,
      source: state.source, run: state.run, mode: state.mode, stage: saved.stageAtSave,
    };
    const title = `${saved.titleAtSave.slice(0, 82)} \u00b7 restored`;
    return this.create('hearth', randomId('restore-'), 'LOCAL', title, {
      origin, working: { summary: saved.summary, nextStep: saved.nextStep },
    });
  }

  edit(id: string, revision: unknown, field: unknown, value: unknown): boolean {
    const state = this.state(id);
    this.check(state, revision);
    if (field !== 'title' && field !== 'shelf' && field !== 'pinned' && field !== 'reminder') {
      throw new TaskArchiveFault('not_reversible');
    }
    let next: string | boolean;
    if (field === 'title') next = safeText(value, 90);
    else if (field === 'shelf') {
      if (value !== 'working' && value !== 'archived' && value !== 'later') throw new TaskArchiveFault('invalid_shelf');
      next = value;
    } else if (field === 'pinned') {
      if (typeof value !== 'boolean') throw new TaskArchiveFault('invalid_pin');
      next = value;
    } else {
      if (value !== 'active' && value !== 'later') throw new TaskArchiveFault('invalid_reminder');
      next = value;
    }
    const current = field === 'reminder' ? (state.shelf === 'later' ? 'later' : 'active') : state[field];
    if (current === next) return false;
    this.append(id, 'edit', { field, from: current, to: next });
    return true;
  }

  undo(id: string, revision: unknown, target: unknown): void {
    const state = this.state(id);
    this.check(state, revision);
    const seq = safeRevision(target);
    if (!state.undo || state.undo.seq !== seq) throw new TaskArchiveFault('undo_unavailable');
    const { field, from, to } = state.undo;
    this.append(id, 'undo', { target: seq, field, from: to, to: from });
  }

  /** Hearth-owned reminder metadata; an inverse record is written by undo(). */
  setReminder(id: string, active: boolean): boolean {
    const state = this.state(id);
    const field: EditableField = 'reminder';
    const next = active ? 'active' : 'later';
    const current = state.shelf === 'later' ? 'later' : 'active';
    if (current === next) return false;
    this.append(id, 'edit', { field, from: current, to: next });
    return true;
  }

  sample(): string {
    const existing = this.find('pytorch', 'test-hearth-train-01', 'TEST');
    if (existing) return existing.id;
    const id = this.create('pytorch', 'test-hearth-train-01', 'TEST', 'TEST training fixture \u00b7 delivered by Little Fat Fish');
    this.append(id, 'trace', { stage: 'started', summary: 'Start the CPU fixture for one verification pass.', eventId: 'test-1' });
    this.append(id, 'trace', { stage: 'progress', summary: 'Finished step 12; recorded the current observation.', eventId: 'test-2' });
    const state = this.state(id);
    this.append(id, 'checkpoint', {
      label: 'Step 12 \u00b7 before decision', summary: 'The first 12 steps are complete; the preliminary result is usable.',
      nextStep: 'Compare the two sample groups before continuing.', basedOn: state.revision,
      titleAtSave: state.title, stageAtSave: state.stage,
    });
    this.append(id, 'trace', { stage: 'needs_input', summary: 'Waiting for confirmation of the next sample group.', eventId: 'test-3' });
    return id;
  }

  /** Ingest existing Hearth archive records without copying external transcripts. */
  syncArchiveRecords(records: readonly ArchiveRecord[]): { added: number; conflicts: number } {
    let added = 0;
    let conflicts = 0;
    const ordered = [...records].sort((a, b) => a.seq - b.seq);
    for (const record of ordered) {
      const event = record.event;
      if (!event?.event_id || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(event.event_id)) continue;
      const source = record.origin === 'pytorch' ? 'pytorch' : 'hearth';
      const run = record.origin === 'pytorch' && event.artifact?.run_id
        ? event.artifact.run_id.replace(/[^A-Za-z0-9_.:-]/g, '-').slice(0, 96)
        : `events-${record.dataSource}`;
      const mode = record.dataSource.toUpperCase() as Exclude<TaskMode, 'LOCAL'>;
      if (!['LIVE', 'REPLAY', 'TEST'].includes(mode)) continue;
      const stage: TaskStage = event.type === 'research.started' ? 'started'
        : event.type === 'research.failed' || event.type === 'research.blocked' || event.type === 'review.blocked' ? 'failed'
        : event.type === 'research.completed' || event.type.startsWith('review.') ? 'completed'
        : 'progress';
      const summary = [event.message, event.artifact?.title, event.artifact?.verdict_reason]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
        ?.slice(0, 600) ?? event.type;
      const title = event.artifact?.title?.trim() || (record.origin === 'pytorch' ? 'PyTorch report' : 'Hearth event');
      try {
        const result = this.ingest({
          source, run, mode, eventId: event.event_id, stage, summary, title,
          at: event.timestamp || new Date(record.receivedAt).toISOString(),
        });
        if (!result.duplicate) added += 1;
      } catch (error) {
        if (error instanceof TaskArchiveFault && error.code === 'event_conflict') conflicts += 1;
        else throw error;
      }
    }
    return { added, conflicts };
  }
}

export function createTaskArchive(storage: KeyValueStorage | null, clock?: () => string): TaskArchive {
  return new TaskArchive(storage, STORAGE_KEY, clock);
}