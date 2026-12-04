import { ASSET_SOURCES, frameUrls, runtimeUrl, type AssetSource, type AssetSourceId, type CelFrame, type CellRect } from './asset-sources';

export type LoadStatus = 'idle' | 'loading' | 'ok' | 'missing' | 'timeout' | 'size_mismatch' | 'descriptor_invalid';

export interface SourceInfo {
  status: LoadStatus;
  /** 实测图片尺寸（帧序列为单帧尺寸） */
  size?: { w: number; h: number };
  /** 图集 / rig 的全部 cell；单图为 imageCell 或整图 */
  cells?: readonly CellRect[];
  frameUrls?: readonly string[];
  celFrames?: readonly CelFrame[];
}

export interface LoaderDeps {
  loadImage(url: string): Promise<{ w: number; h: number }>;
  fetchJson(url: string): Promise<unknown>;
  fetchText?(url: string): Promise<string>;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  warn(message: string): void;
  timeoutMs?: number;
}

function parseCellArray(list: unknown): CellRect[] | null {
  if (!Array.isArray(list)) return null;
  const cells: CellRect[] = [];
  for (const item of list) {
    const c = (item as { cell?: unknown } | null)?.cell;
    if (!Array.isArray(c) || c.length !== 4 || !c.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    const [x, y, w, h] = c as number[];
    if ((w as number) <= 0 || (h as number) <= 0) return null;
    cells.push({ x: x as number, y: y as number, w: w as number, h: h as number });
  }
  return cells;
}

/** 解析 atlas.json（按图片文件名分组）或 penguin-rig.json（数组）。只使用 cell，不依赖含义未写明的 support 数组。 */
export function parseDescriptor(source: AssetSource, json: unknown): CellRect[] | null {
  if (!source.sheet) return null;
  let cells: CellRect[] | null;
  if (source.sheet.format === 'fish-atlas') {
    if (typeof json !== 'object' || json === null || !source.sheet.key) return null;
    cells = parseCellArray((json as Record<string, unknown>)[source.sheet.key]);
  } else {
    cells = parseCellArray(json);
  }
  if (!cells || cells.length < source.sheet.minCells) return null;
  return cells;
}

/** 解析 cels.tsv（每行 `000.png\tx\ty\tw\th`），保留精确偏移；格式错误或帧数不符返回 null。 */
export function parseCelsTsv(tsvText: string, dirUrl: string, expectedCount: number): CelFrame[] | null {
  if (!Number.isInteger(expectedCount) || expectedCount <= 0) return null;
  const base = dirUrl.replace(/\/+$/, '');
  const frames: CelFrame[] = [];
  for (const rawLine of tsvText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length !== 5) return null;
    const [file, xs, ys, ws, hs] = parts as [string, string, string, string, string];
    if (!/^[A-Za-z0-9_.-]+\.png$/.test(file) || file.includes('..')) return null;
    if (!xs.trim() || !ys.trim() || !ws.trim() || !hs.trim()) return null;
    const x = Number(xs);
    const y = Number(ys);
    const w = Number(ws);
    const h = Number(hs);
    if (![x, y, w, h].every((n) => Number.isFinite(n))) return null;
    if (x < 0 || y < 0 || w <= 0 || h <= 0) return null;
    frames.push({ url: `${base}/${file}`, x, y, w, h });
  }
  return frames.length === expectedCount ? frames : null;
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (next < items.length) {
        const idx = next;
        next += 1;
        try {
          const value = await fn(items[idx] as T, idx);
          results[idx] = { status: 'fulfilled', value };
        } catch (reason) {
          results[idx] = { status: 'rejected', reason };
        }
      }
    }),
  );
  return results;
}

/**
 * 素材加载器：每个 Asset_Source 第一次进入渲染时开始加载；10 秒内完成且尺寸与登记一致才算 ok（Requirement 2.2、2.3）。
 * 图集还要成功读取描述文件；帧序列必须全部帧都加载成功才算 ok，否则整段视为缺失，绝不跳帧播放。
 */
export class AssetLoader {
  private readonly info = new Map<AssetSourceId, SourceInfo>();
  private readonly listeners = new Set<() => void>();
  private readonly jsonCache = new Map<string, Promise<unknown>>();
  private readonly textCache = new Map<string, Promise<string>>();
  private version = 0;

  constructor(private readonly deps: LoaderDeps) {}

  getVersion = (): number => this.version;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get(id: AssetSourceId): SourceInfo | undefined {
    return this.info.get(id);
  }

  request(id: AssetSourceId): void {
    if (this.info.has(id)) return;
    this.set(id, { status: 'loading' });
    const source = ASSET_SOURCES[id];
    const timeoutMs = this.deps.timeoutMs ?? 10_000;
    let settled = false;
    const timer = this.deps.setTimeout(() => {
      if (settled) return;
      settled = true;
      this.set(id, { status: 'timeout' });
      this.deps.warn(`[assets] ${id} 加载超时 / load timeout`);
    }, timeoutMs);
    this.load(source).then(
      (result) => {
        if (settled) return;
        settled = true;
        this.deps.clearTimeout(timer);
        this.set(id, result);
        if (result.status !== 'ok' && source.delivery !== 'pending') {
          this.deps.warn(`[assets] ${id}: ${result.status}`);
        }
      },
      () => {
        if (settled) return;
        settled = true;
        this.deps.clearTimeout(timer);
        this.set(id, { status: 'missing' });
      },
    );
  }

  private set(id: AssetSourceId, info: SourceInfo): void {
    this.info.set(id, info);
    this.version += 1;
    for (const l of [...this.listeners]) l();
  }

  private json(url: string): Promise<unknown> {
    let p = this.jsonCache.get(url);
    if (!p) {
      p = this.deps.fetchJson(url);
      this.jsonCache.set(url, p);
    }
    return p;
  }

  private text(url: string): Promise<string> {
    let p = this.textCache.get(url);
    if (!p) {
      if (!this.deps.fetchText) return Promise.reject(new Error('fetchText not provided'));
      p = this.deps.fetchText(url);
      this.textCache.set(url, p);
    }
    return p;
  }

  private sizeOk(source: AssetSource, size: { w: number; h: number }): boolean {
    return !source.expectedSize || (source.expectedSize.w === size.w && source.expectedSize.h === size.h);
  }

  private async load(source: AssetSource): Promise<SourceInfo> {
    if (source.kind === 'cels' && source.cels) {
      let tsvText: string;
      try {
        tsvText = await this.text(runtimeUrl(source.cels.tsvPath));
      } catch {
        return { status: 'descriptor_invalid' };
      }
      const celFrames = parseCelsTsv(tsvText, runtimeUrl(source.cels.dir), source.cels.count);
      if (!celFrames || celFrames.length === 0) return { status: 'descriptor_invalid' };

      const firstFrame = celFrames[0]!;
      let firstSize: { w: number; h: number };
      try {
        firstSize = await this.deps.loadImage(firstFrame.url);
      } catch {
        return { status: 'missing' };
      }
      if (firstSize.w !== firstFrame.w || firstSize.h !== firstFrame.h) return { status: 'size_mismatch' };

      const rest = await mapLimit(celFrames.slice(1), 8, (f) => this.deps.loadImage(f.url));
      for (let i = 0; i < rest.length; i += 1) {
        const r = rest[i]!;
        if (r.status === 'rejected') return { status: 'missing' };
        const expected = celFrames[i + 1]!;
        if (r.value.w !== expected.w || r.value.h !== expected.h) return { status: 'size_mismatch' };
      }
      const { canvas } = source.cels;
      return {
        status: 'ok',
        size: canvas,
        cells: [{ x: 0, y: 0, w: canvas.w, h: canvas.h }],
        frameUrls: celFrames.map((f) => f.url),
        celFrames,
      };
    }

    if (source.kind === 'frames') {
      const urls = frameUrls(source);
      // 先试第一帧：不存在时不再请求其余帧
      let first: { w: number; h: number };
      try {
        first = await this.deps.loadImage(urls[0] as string);
      } catch {
        return { status: 'missing' };
      }
      if (!this.sizeOk(source, first)) return { status: 'size_mismatch' };
      const rest = await mapLimit(urls.slice(1), 8, (u) => this.deps.loadImage(u));
      for (const r of rest) {
        if (r.status === 'rejected') return { status: 'missing' };
        if (!this.sizeOk(source, r.value)) return { status: 'size_mismatch' };
      }
      return { status: 'ok', size: first, frameUrls: urls, cells: [{ x: 0, y: 0, w: first.w, h: first.h }] };
    }

    let size: { w: number; h: number };
    try {
      size = await this.deps.loadImage(runtimeUrl(source.path));
    } catch {
      return { status: 'missing' };
    }
    if (!this.sizeOk(source, size)) return { status: 'size_mismatch' };

    if (source.kind === 'sheet' && source.sheet) {
      let json: unknown;
      try {
        json = await this.json(runtimeUrl(source.sheet.descriptorPath));
      } catch {
        return { status: 'descriptor_invalid' };
      }
      const cells = parseDescriptor(source, json);
      if (!cells) return { status: 'descriptor_invalid' };
      return { status: 'ok', size, cells };
    }
    return { status: 'ok', size, cells: [source.imageCell ?? { x: 0, y: 0, w: size.w, h: size.h }] };
  }
}

export function createBrowserLoader(): AssetLoader {
  return new AssetLoader({
    loadImage: (url) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error(`image failed: ${url}`));
        img.src = url;
      }),
    fetchJson: async (url) => {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return JSON.parse(text) as unknown; // 开发服务器对缺失文件返回 index.html，解析失败即视为描述文件无效
    },
    fetchText: async (url) => {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    },
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h as number),
    warn: (m) => console.warn(m),
  });
}
