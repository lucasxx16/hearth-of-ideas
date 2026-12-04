import {beforeEach, describe, expect, it, vi} from 'vitest';

type Invoke = (name: string, args?: Record<string, unknown>) => Promise<unknown>;
class FakeChannel<T> {onmessage: (message: T) => void = () => undefined;}

async function load(invoke: Invoke) {
  vi.resetModules();
  const core = {invoke, Channel: FakeChannel};
  (globalThis as unknown as {window: unknown}).window = {__TAURI__: {core}};
  return import('../../src/desktop/backend-client');
}

describe('backend client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('does not invoke anything until Connect is requested', async () => {
    const calls: string[] = [];
    const client = await load(async (name) => {
      calls.push(name);
      return {models: ['qwen2.5:0.5b'], connection: 'reused'};
    });
    expect(calls).toEqual([]);
    client.selectBackend('llama.cpp');
    expect(calls).toEqual([]);
    await client.connectBackend();
    expect(calls).toEqual(['backend_connect']);
    expect(client.backendSnapshot()).toMatchObject({
      backend: 'llama.cpp', model: 'qwen2.5:0.5b', models: ['qwen2.5:0.5b'], status: 'connected', connection: 'reused',
    });
    expect(client.grokNoticeSnapshot()).toEqual({kind: 'ready'});
  });

  it('maps native errors and keeps a no-model service distinct', async () => {
    const client = await load(async () => {throw 'port_in_use';});
    await client.connectBackend();
    expect(client.backendSnapshot()).toMatchObject({status: 'error', error: 'port_in_use'});
    expect(client.grokNoticeSnapshot()).toEqual({kind: 'error', backend: 'ollama', code: 'port_in_use'});
    const empty = await load(async () => ({models: [], connection: 'started'}));
    await empty.connectBackend();
    expect(empty.backendSnapshot()).toMatchObject({status: 'error', error: 'no_models', connection: 'started'});
    expect(empty.grokNoticeSnapshot()).toEqual({kind: 'decision', reason: 'no_models'});
  });

  it('asks for a model choice only when multiple actual models exist', async () => {
    const client = await load(async () => ({models: ['a', 'b'], connection: 'started'}));
    await client.connectBackend();
    expect(client.grokNoticeSnapshot()).toEqual({kind: 'decision', reason: 'choose_model'});
    client.selectModel('b');
    expect(client.grokNoticeSnapshot()).toEqual({kind: 'ready'});
  });

  it('streams actual deltas, completes, and can cancel', async () => {
    let channel: FakeChannel<{type: string; text?: string; reason?: string; code?: string}> | null = null;
    const calls: string[] = [];
    const client = await load(async (name, args) => {
      calls.push(name);
      if (name === 'backend_connect') return {models: ['qwen2.5:0.5b'], connection: 'started'};
      if (name === 'backend_chat_start') {
        channel = args?.onEvent as FakeChannel<{type: string; text?: string; reason?: string; code?: string}>;
        queueMicrotask(() => {
          channel?.onmessage({type: 'delta', text: 'Hello'});
          channel?.onmessage({type: 'delta', text: ' local'});
          channel?.onmessage({type: 'done', reason: 'stop'});
        });
      }
      return undefined;
    });
    await client.connectBackend();
    const deltas: string[] = [];
    const handle = client.startChat('Hi', (text) => deltas.push(text));
    await expect(handle.done).resolves.toEqual({text: 'Hello local', reason: 'stop'});
    expect(deltas).toEqual(['Hello', 'Hello local']);
    handle.cancel();
    await Promise.resolve();
    expect(calls).toContain('backend_chat_cancel');
  });

  it('surfaces cancellation and truncated streams', async () => {
    let channel: FakeChannel<{type: string; code?: string}> | null = null;
    const client = await load(async (name, args) => {
      if (name === 'backend_connect') return {models: ['m'], connection: 'reused'};
      if (name === 'backend_chat_start') {
        channel = args?.onEvent as FakeChannel<{type: string; code?: string}>;
        queueMicrotask(() => channel?.onmessage({type: 'error', code: 'cancelled'}));
      }
      return undefined;
    });
    await client.connectBackend();
    const before = client.grokNoticeSnapshot();
    expect(before).toEqual({kind: 'ready'});
    const handle = client.startChat('Hi', () => undefined);
    await expect(handle.done).rejects.toThrow('cancelled');
    expect(client.grokNoticeSnapshot()).toEqual(before);
  });
});