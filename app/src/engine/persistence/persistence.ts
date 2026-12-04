import type { KeyValueStorage } from '../ports';
import { MemoryStorage } from './memory-storage';
import { PERSIST_KEYS, SCHEMA_VERSION, type PersistKey } from './keys';

export type LoadResult = { status: 'missing' } | { status: 'corrupt' } | { status: 'ok'; data: unknown };

export interface Persistence {
  /** false：localStorage 不可用，已退回内存存储 */
  readonly available: boolean;
  load(key: PersistKey): LoadResult;
  /** false 表示写入失败（异常已捕获） */
  save(key: PersistKey, data: unknown): boolean;
}

const PROBE_KEY = 'hearth.v1.__probe__';

/** 读写测试键都包在 try 中；任何一步失败即视为不可用。 */
export function probeStorage(storage: KeyValueStorage | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROBE_KEY, '1');
    const ok = storage.getItem(PROBE_KEY) === '1';
    storage.removeItem(PROBE_KEY);
    return ok;
  } catch {
    return false;
  }
}

export function createPersistence(storage: KeyValueStorage | null): Persistence {
  const available = probeStorage(storage);
  const backend: KeyValueStorage = available && storage ? storage : new MemoryStorage();

  return {
    available,
    load(key) {
      let text: string | null;
      try {
        text = backend.getItem(PERSIST_KEYS[key]);
      } catch {
        return { status: 'corrupt' };
      }
      if (text === null) return { status: 'missing' };
      try {
        const parsed: unknown = JSON.parse(text);
        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          (parsed as { schema?: unknown }).schema !== SCHEMA_VERSION ||
          !('data' in parsed)
        ) {
          return { status: 'corrupt' };
        }
        return { status: 'ok', data: (parsed as { data: unknown }).data };
      } catch {
        return { status: 'corrupt' };
      }
    },
    save(key, data) {
      try {
        backend.setItem(PERSIST_KEYS[key], JSON.stringify({ schema: SCHEMA_VERSION, data }));
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** UI 层读取语言（首屏渲染前同步调用）；不经过引擎。 */
export function readStoredLanguage(storage: KeyValueStorage | null): string | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(PERSIST_KEYS.lang);
    if (text === null) return null;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && (parsed as { schema?: unknown }).schema === SCHEMA_VERSION) {
      const data = (parsed as { data?: unknown }).data;
      return typeof data === 'string' ? data : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredLanguage(storage: KeyValueStorage | null, lang: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PERSIST_KEYS.lang, JSON.stringify({ schema: SCHEMA_VERSION, data: lang }));
    return true;
  } catch {
    return false;
  }
}
