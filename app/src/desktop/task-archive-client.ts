import {useCallback,useEffect,useMemo,useState} from 'react';
import type {ArchiveRecord} from '../engine/types';
import type {KeyValueStorage} from '../engine/ports';
import {TaskArchive,type TaskState} from '../engine/archive/task-archive';

function browserStorage(): KeyValueStorage | null {
  try {
    const storage = window.localStorage;
    storage.getItem('hearth.v1.taskArchive.probe');
    return storage;
  } catch {
    return null;
  }
}
let shared: TaskArchive | null = null;
export function taskArchive(): TaskArchive {
  if (!shared) shared = new TaskArchive(browserStorage());
  return shared;
}

/** Keep the Hearth event trail in step with the existing archive, then expose immutable views. */
export function useTaskArchive(records: readonly ArchiveRecord[]): {
  archive: TaskArchive;
  tasks: TaskState[];
  refresh(): void;
} {
  const archive = useMemo(() => taskArchive(), []);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const result = archive.syncArchiveRecords(records);
    if (result.added > 0 || result.conflicts > 0) refresh();
  }, [archive, records, refresh]);
  const tasks = useMemo(() => archive.list(), [archive, revision]);
  return {archive, tasks, refresh};
}