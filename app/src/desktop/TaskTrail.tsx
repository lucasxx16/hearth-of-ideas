import {useMemo,useState} from 'react';
import {localTime} from '../components/hud/format';
import {useI18n} from '../i18n/I18nProvider';
import {TaskArchiveFault,type TaskArchive,type TaskEvent,type TaskState,type TaskView} from '../engine/archive/task-archive';
import './TaskTrail.css';

function eventSummary(event: TaskEvent, t: (key: string) => string): string {
  const data = event.data;
  if (typeof data.summary === 'string') return data.summary;
  if (typeof data.label === 'string') return data.label;
  if (event.kind === 'edit' || event.kind === 'undo') {
    return `${t(`archive.task.edit.${String(data.field)}`)}: ${String(data.from)} → ${String(data.to)}`;
  }
  if (event.kind === 'created') return t('archive.task.stage.created');
  if (event.kind === 'restored') return t('archive.task.localDraft');
  return event.kind;
}
function stageLabel(stage: string, t: (key: string) => string): string {
  return t(`archive.task.stage.${stage}`);
}

export function TaskTrail({archive,tasks,refresh}: {archive: TaskArchive; tasks: TaskState[]; refresh(): void}) {
  const {t, lang} = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [note, setNote] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const view: TaskView | null = useMemo(() => {
    if (!selected) return null;
    try {
      return archive.view(selected);
    } catch {
      return null;
    }
  }, [archive, selected, tasks]);
  const choose = (id: string) => {
    setSelected(id);
    setFeedback('');
    setNote('');
    setTitleDraft(tasks.find((task) => task.id === id)?.title ?? '');
  };
  const run = (action: () => string | void) => {
    try {
      const message = action();
      if (message) setFeedback(message);
      refresh();
    } catch (error) {
      const code = error instanceof TaskArchiveFault ? error.code : 'unknown';
      setFeedback(t(`archive.task.fault.${code}`));
    }
  };
  const saveCheckpoint = () => {
    if (!view) return;
    const latest = view.events[view.events.length - 1];
    const summary = latest ? eventSummary(latest, t) : view.title;
    run(() => {
      archive.checkpoint(
        view.id,
        view.revision,
        t('archive.task.checkpointLabel', {n: view.checkpoints.length + 1}),
        summary,
        view.working?.nextStep ?? '',
      );
      return t('archive.task.checkpointSaved');
    });
  };
  const restore = (checkpoint: number) => {
    if (!view) return;
    run(() => {
      const id = archive.restore(view.id, view.revision, checkpoint);
      setSelected(id);
      return t('archive.task.restored');
    });
  };
  const addNote = () => {
    if (!view || !note.trim()) return;
    run(() => {
      archive.note(view.id, view.revision, note);
      setNote('');
    });
  };
  const rename = () => {
    if (!view || !titleDraft.trim()) return;
    run(() => {
      archive.edit(view.id, view.revision, 'title', titleDraft);
    });
  };
  const togglePin = () => {
    if (!view) return;
    run(() => {
      archive.edit(view.id, view.revision, 'pinned', !view.pinned);
    });
  };
  const toggleShelf = () => {
    if (!view) return;
    run(() => {
      archive.edit(view.id, view.revision, 'shelf', view.shelf === 'archived' ? 'working' : 'archived');
    });
  };
  const undo = () => {
    if (!view?.undo) return;
    run(() => {
      archive.undo(view.id, view.revision, view.undo!.seq);
      return t('archive.task.undoDone');
    });
  };
  const shown = tasks.slice(0, 12);
  return <section className="task-trail" data-task-trail aria-labelledby="task-trail-title">
   <header className="task-trail-head">
    <h2 id="task-trail-title">{t('archive.task.title')}</h2>
    <button type="button" data-task-sample onClick={() => run(() => {archive.sample();})}>{t('archive.task.loadTest')}</button>
   </header>
   <p className="archive-session-note" data-task-test-label>{t('archive.task.testLabel')}</p>
   {!shown.length && <p className="archive-session-note">{t('archive.task.empty')}</p>}
   {!!shown.length && <ul className="task-trail-list">{shown.map((task) => <li key={task.id}>
    <button type="button" data-task-id={task.id} aria-pressed={selected === task.id} onClick={() => choose(task.id)}>
     <strong>{task.title}</strong>
     <small>{task.mode} · {task.source} · {stageLabel(task.stage, t)}</small>
    </button>
   </li>)}</ul>}
   {view && <div className="task-trail-detail" data-task-detail={view.id}>
    <header>
     <strong>{view.title}</strong>
     <small data-task-revision>{t('archive.task.revision', {revision: view.revision})}</small>
    </header>
    <p className="task-trail-meta">
     <span>{view.mode}</span><span>{view.source}</span><span>{stageLabel(view.stage, t)}</span>
     {view.mode === 'LOCAL' && <span>{t('archive.task.localDraft')}</span>}
    </p>
    {view.origin && <p className="task-trail-origin" data-task-origin>
     {t('archive.task.origin', {task: view.origin.taskId, checkpoint: view.origin.checkpoint})}
    </p>}
    <div className="task-trail-actions">
     <button type="button" data-task-checkpoint onClick={saveCheckpoint}>{t('archive.task.checkpoint')}</button>
     <button type="button" data-task-pin aria-pressed={view.pinned} onClick={togglePin}>{t('archive.task.pin')}</button>
     <button type="button" data-task-shelf onClick={toggleShelf}>{view.shelf === 'archived' ? t('archive.task.unarchive') : t('archive.task.archive')}</button>
     {view.undo && <button type="button" data-task-undo onClick={undo}>{t('archive.task.undo')}</button>}
    </div>
    <label className="task-trail-title-edit"><span>{t('archive.task.edit.title')}</span>
     <input data-task-title value={titleDraft} maxLength={90} onChange={(event) => setTitleDraft(event.currentTarget.value)}/>
     <button type="button" data-task-rename disabled={!titleDraft.trim() || titleDraft === view.title} onClick={rename}>{t('archive.task.saveTitle')}</button>
    </label>
    <h3>{t('archive.task.events')}</h3>
    <ol className="task-trail-events">{view.events.slice(-30).map((event) => <li key={event.seq} data-task-event={event.seq} data-task-kind={event.kind}>
     <header><strong>{event.kind}</strong><small>{localTime(event.at, lang)}</small></header>
     <p>{eventSummary(event, t)}</p>
     {event.kind === 'checkpoint' && <button type="button" data-task-restore={event.seq} onClick={() => restore(event.seq)}>{t('archive.task.restore')}</button>}
    </li>)}</ol>
    <label className="task-trail-note"><span>{t('archive.task.note')}</span>
     <textarea data-task-note rows={2} maxLength={600} value={note} placeholder={t('archive.task.notePlaceholder')}
      onChange={(event) => setNote(event.currentTarget.value)}/>
    </label>
    <button type="button" data-task-note-add disabled={!note.trim()} onClick={addNote}>{t('archive.task.note')}</button>
   </div>}
   {feedback && <p className="archive-session-note" role="status" data-task-feedback>{feedback}</p>}
  </section>;
}