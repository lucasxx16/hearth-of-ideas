import {describe, expect, it} from 'vitest';
import type {KeyValueStorage} from '../../src/engine/ports';
import type {ArchiveRecord} from '../../src/engine/types';
import {TaskArchive,TaskArchiveFault} from '../../src/engine/archive/task-archive';

class MemoryStorage implements KeyValueStorage {
  private values = new Map<string, string>();
  getItem(key: string) {return this.values.get(key) ?? null;}
  setItem(key: string, value: string) {this.values.set(key, value);}
  removeItem(key: string) {this.values.delete(key);}
  snapshot() {return new Map(this.values);}
}
const at = () => '2026-12-04T12:00:00.000Z';
const make = (storage: MemoryStorage | null = new MemoryStorage()) => new TaskArchive(storage, 'test.archive', at);

function record(seq: number, id: string, type: ArchiveRecord['event']['type'], source: ArchiveRecord['dataSource'] = 'live'): ArchiveRecord {
  return {
    seq,
    receivedAt: Date.parse('2026-12-04T11:00:00Z') + seq,
    dataSource: source,
    event: {
      event_id: id,
      type,
      timestamp: '2026-12-04T11:00:00.000Z',
      message: `message ${id}`,
      artifact: {
        run_id: 'run-1', candidate_id: 'candidate', title: `Title ${id}`, summary: 'summary',
        source_url: '', verdict: 'pending', verdict_reason: 'reason', timestamp: '2026-12-04T11:00:00.000Z', is_replay: source === 'replay',
      },
    },
  };
}

describe('TaskArchive', () => {
  it('deduplicates stable event ids and rejects conflicting duplicates', () => {
    const archive = make();
    const input = {source: 'pytorch', run: 'run-1', mode: 'TEST' as const, eventId: 'evt-1', stage: 'started' as const, summary: 'first'};
    const first = archive.ingest(input);
    const duplicate = archive.ingest(input);
    expect(duplicate).toEqual({id: first.id, duplicate: true});
    expect(archive.view(first.id).events).toHaveLength(2);
    expect(() => archive.ingest({...input, summary: 'changed'})).toThrowError(TaskArchiveFault);
    expect(archive.view(first.id).events).toHaveLength(2);
  });

  it('keeps the same trail after a reload and appends in receive order', () => {
    const storage = new MemoryStorage();
    const archive = make(storage);
    archive.ingest({source: 'hearth', run: 'events-live', mode: 'LIVE', eventId: 'a', stage: 'started', summary: 'one'});
    archive.ingest({source: 'hearth', run: 'events-live', mode: 'LIVE', eventId: 'b', stage: 'progress', summary: 'two'});
    const before = archive.view(archive.list()[0].id);
    const reloaded = make(storage);
    const after = reloaded.view(before.id);
    expect(after).toEqual(before);
    expect(after.events.map((event) => event.seq)).toEqual([1, 2, 3]);
  });

  it('forks a checkpoint into a LOCAL draft without changing the parent', () => {
    const archive = make();
    const id = archive.sample();
    const parent = archive.view(id);
    const checkpoint = parent.checkpoints[0];
    const restoredId = archive.restore(id, parent.revision, checkpoint.seq);
    const restored = archive.view(restoredId);
    const parentAfter = archive.view(id);
    expect(restored.mode).toBe('LOCAL');
    expect(restored.stage).toBe('draft');
    expect(restored.origin).toMatchObject({taskId: id, checkpoint: checkpoint.seq, mode: 'TEST'});
    expect(restored.working).toEqual({summary: checkpoint.summary, nextStep: checkpoint.nextStep});
    expect(parentAfter).toEqual(parent);
  });

  it('uses compensating records for metadata undo and preserves history', () => {
    const archive = make();
    const id = archive.createLocal('Original');
    const original = archive.view(id);
    expect(archive.edit(id, original.revision, 'title', 'Renamed')).toBe(true);
    const renamed = archive.view(id);
    expect(renamed.title).toBe('Renamed');
    archive.undo(id, renamed.revision, renamed.undo!.seq);
    const restored = archive.view(id);
    expect(restored.title).toBe('Original');
    expect(restored.events).toHaveLength(original.events.length + 2);
    expect(restored.events.at(-1)).toMatchObject({kind: 'undo', data: {field: 'title', from: 'Renamed', to: 'Original'}});
  });

  it('guards stale revisions and unsupported undo', () => {
    const archive = make();
    const id = archive.createLocal('Original');
    const view = archive.view(id);
    expect(() => archive.edit(id, view.revision + 1, 'title', 'Stale')).toThrowError(TaskArchiveFault);
    expect(() => archive.undo(id, view.revision, 999)).toThrowError(TaskArchiveFault);
    expect(() => archive.edit(id, view.revision, 'unknown', 'value')).toThrowError(TaskArchiveFault);
  });

  it('records Remind Later as reversible Hearth metadata', () => {
    const archive = make();
    const id = archive.ensureLocal('hearth', 'action-pi-1', 'Pi question');
    expect(archive.setReminder(id, false)).toBe(true);
    const later = archive.view(id);
    expect(later.shelf).toBe('later');
    archive.undo(id, later.revision, later.undo!.seq);
    const restored = archive.view(id);
    expect(restored.shelf).toBe('working');
    expect(restored.events.map((event) => event.kind)).toEqual(['created', 'edit', 'undo']);
  });

  it('syncs existing archive records once and keeps TEST/LIVE/REPLAY separate', () => {
    const archive = make();
    const records = [record(1, 'one', 'research.started'), record(2, 'two', 'research.completed', 'test'), record(3, 'three', 'research.completed', 'replay')];
    expect(archive.syncArchiveRecords(records).added).toBe(3);
    expect(archive.syncArchiveRecords(records)).toEqual({added: 0, conflicts: 0});
    const modes = archive.list().map((task) => task.mode).sort();
    expect(modes).toEqual(['LIVE', 'REPLAY', 'TEST']);
  });

  it('does not overwrite a corrupt store', () => {
    const storage = new MemoryStorage();
    storage.setItem('test.archive', '{broken');
    const archive = make(storage);
    archive.createLocal('memory only');
    expect(storage.getItem('test.archive')).toBe('{broken');
  });
});