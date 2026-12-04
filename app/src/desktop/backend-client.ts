import {useSyncExternalStore} from 'react';

export const BACKENDS = ['ollama', 'llama.cpp', 'koboldcpp', 'lmstudio'] as const;
export type BackendId = (typeof BACKENDS)[number];
export type ConnectionKind = 'idle' | 'connecting' | 'connected' | 'error';
export interface BackendSnapshot {
  backend: BackendId;
  model: string;
  models: readonly string[];
  connection: string | null;
  status: ConnectionKind;
  error: string | null;
}
export type ChatEvent =
  | {type: 'delta'; text: string}
  | {type: 'done'; reason: 'stop' | 'length'}
  | {type: 'error'; code: string};
export type GrokNotice =
  | {kind: 'decision'; reason: 'choose_model' | 'no_models'}
  | {kind: 'error'; backend: BackendId; code: string}
  | {kind: 'ready'}
  | null;
export interface ChatResult {text: string; reason: 'stop' | 'length'}
export interface ChatHandle {
  requestId: string;
  done: Promise<ChatResult>;
  cancel(): void;
}
type Core = {
  invoke<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T>;
  Channel?: new <T>() => {onmessage: (message: T) => void};
};
type Listener = () => void;

const backendKey = 'hearth.v1.backend';
const modelKey = 'hearth.v1.backendModel';
const snapshotKey = 'hearth.v1.backendSnapshot';
const noticeKey = 'hearth.v1.backendNotice';
const listeners = new Set<Listener>();
const noticeListeners = new Set<Listener>();
let notice: GrokNotice = null;
let snapshot: BackendSnapshot = {backend: 'ollama', model: '', models: [], connection: null, status: 'idle', error: null};
const syncChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hearth22-backend');
function readStored() {
  try {
    const raw = localStorage.getItem(snapshotKey);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<BackendSnapshot>;
      if (saved && (BACKENDS as readonly string[]).includes(String(saved.backend))) {
        snapshot = {
          backend: saved.backend as BackendId,
          model: typeof saved.model === 'string' ? saved.model : '',
          models: Array.isArray(saved.models) ? saved.models.filter((m): m is string => typeof m === 'string') : [],
          connection: typeof saved.connection === 'string' ? saved.connection : null,
          status: saved.status === 'connected' || saved.status === 'error' || saved.status === 'connecting' ? saved.status : 'idle',
          error: typeof saved.error === 'string' ? saved.error : null,
        };
      }
    }
    const rawNotice = localStorage.getItem(noticeKey);
    if (rawNotice) {
      const saved = JSON.parse(rawNotice) as GrokNotice;
      if (saved === null) notice = null;
      else if (saved && (saved.kind === 'ready' || saved.kind === 'decision' || saved.kind === 'error')) notice = saved;
    } else notice = null;
  } catch {/* Keep the in-memory defaults. */}
}
function publish() {
  try {
    localStorage.setItem(snapshotKey, JSON.stringify(snapshot));
    localStorage.setItem(noticeKey, JSON.stringify(notice));
    syncChannel?.postMessage({type: 'sync'});
  } catch {/* Cross-window notice is best-effort; the current window stays correct. */}
}
function applyStored() {
  const before = JSON.stringify([snapshot, notice]);
  readStored();
  if (JSON.stringify([snapshot, notice]) === before) return;
  emit();
  for (const listener of noticeListeners) listener();
}
if (syncChannel) syncChannel.onmessage = (event) => {if (event.data?.type === 'sync') applyStored();};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key === snapshotKey || event.key === noticeKey) applyStored();
  });
}
readStored();
try {
  const saved = localStorage.getItem(backendKey);
  if (saved && (BACKENDS as readonly string[]).includes(saved)) snapshot.backend = saved as BackendId;
  const model = localStorage.getItem(modelKey);
  if (model) snapshot.model = model;
} catch {/* Keep the in-memory default. */}

function emit() {
  for (const listener of listeners) listener();
}
function update(patch: Partial<BackendSnapshot>) {
  snapshot = {...snapshot, ...patch};
  try {
    localStorage.setItem(backendKey, snapshot.backend);
    localStorage.setItem(modelKey, snapshot.model);
  } catch {/* Selection still applies for this session. */}
  publish();
  emit();
}
function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
export function backendCore(): Core | null {
  return (window as Window & {__TAURI__?: {core?: Core}}).__TAURI__?.core ?? null;
}
export function backendSnapshot(): BackendSnapshot {return snapshot;}
export function useBackend(): BackendSnapshot {
  return useSyncExternalStore(subscribe, backendSnapshot, backendSnapshot);
}
export function grokNoticeSnapshot(): GrokNotice {return notice;}
export function setGrokNotice(next: GrokNotice): void {
  notice = next;
  publish();
  for (const listener of noticeListeners) listener();
}
export function useGrokNotice(): GrokNotice {
  return useSyncExternalStore(
    (listener) => {noticeListeners.add(listener); return () => {noticeListeners.delete(listener);};},
    grokNoticeSnapshot,
    grokNoticeSnapshot,
  );
}
export function normalizeBackendError(error: unknown): string {
  if (typeof error === 'string') {
    const match = error.match(/[a-z][a-z0-9_]{2,40}/);
    return match ? match[0] : 'unknown';
  }
  if (error instanceof Error) return normalizeBackendError(error.message);
  return 'unknown';
}
export function selectBackend(backend: BackendId) {
  setGrokNotice(null);
  if (backend === snapshot.backend && snapshot.status !== 'error') return;
  update({backend, models: [], model: '', connection: null, status: 'idle', error: null});
}
export function selectModel(model: string) {
  if (model === snapshot.model) return;
  update({model});
  if (snapshot.status === 'connected' && model) setGrokNotice({kind: 'ready'});
}
export async function connectBackend(): Promise<void> {
  const core = backendCore();
  if (!core) {
    update({status: 'error', error: 'desktop_only'});
    setGrokNotice({kind: 'error', backend: snapshot.backend, code: 'desktop_only'});
    return;
  }
  if (snapshot.status === 'connecting') return;
  const backend = snapshot.backend;
  update({status: 'connecting', error: null});
  setGrokNotice(null);
  try {
    const reply = await core.invoke<{models: string[]; connection: string}>('backend_connect', {backend});
    const models = Array.isArray(reply?.models) ? reply.models.filter((m): m is string => typeof m === 'string') : [];
    const model = models.includes(snapshot.model) ? snapshot.model : models[0] ?? '';
    update({
      models,
      model,
      connection: typeof reply?.connection === 'string' ? reply.connection : 'reused',
      status: models.length ? 'connected' : 'error',
      error: models.length ? null : 'no_models',
    });
    if (!models.length) setGrokNotice({kind: 'decision', reason: 'no_models'});
    else if (models.length > 1) setGrokNotice({kind: 'decision', reason: 'choose_model'});
    else setGrokNotice({kind: 'ready'});
  } catch (error) {
    const code = normalizeBackendError(error);
    update({status: 'error', error: code});
    setGrokNotice({kind: 'error', backend, code});
  }
}

export type LocalTurn={user:string;assistant:string};
const conversation=new Map<string,readonly LocalTurn[]>();
export const conversationKey=(backend:BackendId, model:string)=>JSON.stringify([backend,model]);
export const getConversation=(key:string)=>conversation.get(key)??[];
export function resetConversation(key:string){conversation.delete(key);}
function saveTurn(key:string,user:string,assistant:string){
 if(!conversation.has(key)&&conversation.size>=12){
   const oldest=conversation.keys().next().value;if(oldest)conversation.delete(oldest);
 }
 conversation.set(key,[...getConversation(key),{user:Array.from(user).slice(0,3000).join(''),assistant:Array.from(assistant).slice(0,3000).join('')}].slice(-3));
}

export function startChat(prompt: string, onDelta: (text: string) => void): ChatHandle {
  const core = backendCore();
  const requestId = `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  if (!core?.Channel) {
    return {requestId, done: Promise.reject(new Error('desktop_only')), cancel() {}};
  }
  const channel = new core.Channel<ChatEvent>();
  const {backend,model}=snapshot;
  const key=conversationKey(backend,model);
  const history=getConversation(key);
  let text = '';
  let settled = false;
  let resolveDone: (result: ChatResult) => void;
  let rejectDone: (error: Error) => void;
  const done = new Promise<ChatResult>((resolve, reject) => {resolveDone = resolve; rejectDone = reject;});
  const finish = (fn: () => void) => {
    if (settled) return;
    settled = true;
    fn();
  };
  channel.onmessage = (event) => {
    if (settled || !event || typeof event !== 'object') return;
    if (event.type === 'delta' && typeof event.text === 'string') {
      text += event.text;
      if (text === event.text && snapshot.backend===backend && snapshot.model===model) setGrokNotice({kind: 'ready'});
      onDelta(text);
    } else if (event.type === 'done') {
      finish(() => {
        if(text.trim())saveTurn(key,prompt,text);
        resolveDone({text, reason: event.reason === 'length' ? 'length' : 'stop'});
      });
    } else if (event.type === 'error') {
      const code = event.code || 'unknown';
      if (code !== 'cancelled' && snapshot.backend===backend && snapshot.model===model) setGrokNotice({kind: 'error', backend, code});
      finish(() => rejectDone(new Error(code)));
    }
  };
  void core.invoke('backend_chat_start', {
    requestId, backend, model, prompt, history, onEvent: channel,
  }).catch((error) => {
    const code = normalizeBackendError(error);
    if (code !== 'cancelled' && snapshot.backend===backend && snapshot.model===model) setGrokNotice({kind: 'error', backend, code});
    finish(() => rejectDone(new Error(code)));
  });
  return {
    requestId,
    done,
    cancel() {
      void core.invoke('backend_chat_cancel', {requestId}).catch(() => undefined);
    },
  };
}