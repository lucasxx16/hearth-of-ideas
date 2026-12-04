import type { KeyValueStorage } from '../ports';

/** localStorage 不可用时的内存回退；刷新即丢失（会以 Status_Notice 说明）。 */
export class MemoryStorage implements KeyValueStorage {
  protected readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}
