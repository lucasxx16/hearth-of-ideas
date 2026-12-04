import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { ASSET_SOURCES, runtimeUrl, type AssetSourceId } from '../../src/assets/asset-sources';
import { AssetLoader, parseCelsTsv } from '../../src/assets/loader';
import { validateManifest } from '../../src/assets/manifest-validate';
import { manifestEntries } from '../../src/assets/state-bindings';
import { ArchiveCatalog } from '../../src/components/hud/ArchiveCatalog';
import { UiProvider } from '../../src/components/ui-state';
import { ReplayAdapter, precheckReplaySnapshot } from '../../src/engine/adapters/replay-adapter';
import type { AdapterSink } from '../../src/engine/adapters/sink';
import { DEFAULT_BOARD, applyScript, scriptFor } from '../../src/engine/characters/scripts';
import { ALL_CHARACTER_STATES, CHARACTER_STATES } from '../../src/engine/characters/states';
import { EVENT_TYPES, type ArchiveRecord } from '../../src/engine/types';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { AssetProvider } from '../../src/react/assets-context';
import { EngineProvider } from '../../src/react/engine-context';
import { createHarness, flushPromises } from '../fakes/fakes';

describe('H01–H04 总装集成测试', () => {
  it('parseCelsTsv 严格保留原始 (x, y, w, h) 偏移不重居中，并拒绝格式错误的 TSV', () => {
    const idleTsv = [
      '000.png\t290\t108\t143\t131',
      '001.png\t290\t106\t143\t133',
      '002.png\t290\t103\t142\t136',
      '003.png\t290\t106\t143\t133',
      '004.png\t290\t108\t142\t131',
      '005.png\t290\t108\t143\t131',
    ].join('\n');

    const frames = parseCelsTsv(idleTsv, '/assets/characters/imp/idle/', 6);
    expect(frames).toEqual([
      { url: '/assets/characters/imp/idle/000.png', x: 290, y: 108, w: 143, h: 131 },
      { url: '/assets/characters/imp/idle/001.png', x: 290, y: 106, w: 143, h: 133 },
      { url: '/assets/characters/imp/idle/002.png', x: 290, y: 103, w: 142, h: 136 },
      { url: '/assets/characters/imp/idle/003.png', x: 290, y: 106, w: 143, h: 133 },
      { url: '/assets/characters/imp/idle/004.png', x: 290, y: 108, w: 142, h: 131 },
      { url: '/assets/characters/imp/idle/005.png', x: 290, y: 108, w: 143, h: 131 },
    ]);

    // 拒绝帧数不符、列数不对、负数偏移、零宽高、非数字、非法文件名与非法 expectedCount
    expect(parseCelsTsv(idleTsv, '/assets/characters/imp/idle', 5)).toBeNull();
    expect(parseCelsTsv('000.png\t290\t108\t143', '/assets/characters/imp/idle', 1)).toBeNull();
    expect(parseCelsTsv('000.png\t-1\t108\t143\t131', '/assets/characters/imp/idle', 1)).toBeNull();
    expect(parseCelsTsv('000.png\t290\t108\t0\t131', '/assets/characters/imp/idle', 1)).toBeNull();
    expect(parseCelsTsv('000.png\t290\t108\t143\tabc', '/assets/characters/imp/idle', 1)).toBeNull();
    expect(parseCelsTsv('../000.png\t290\t108\t143\t131', '/assets/characters/imp/idle', 1)).toBeNull();
    expect(parseCelsTsv('000.png\t290\t108\t143\t131', '/assets/characters/imp/idle', 0)).toBeNull();
  });

  it('真实 public/replay/snapshot.json 经预检、ReplayAdapter 与引擎后仅产出 1 条真实 pending replay 记录（T-ARXIV-01-C1）', async () => {
    const snapshotPath = path.resolve(process.cwd(), 'public/replay/snapshot.json');
    const rawSnapshot = fs.readFileSync(snapshotPath, 'utf8');

    const precheck = await precheckReplaySnapshot(async () => ({ ok: true, status: 200, text: rawSnapshot }), '/replay/snapshot.json');
    expect(precheck.ok).toBe(true);
    if (!precheck.ok) return;
    expect(precheck.snapshot.invalid).toHaveLength(0);
    expect(precheck.snapshot.valid).toHaveLength(1);
    expect(precheck.snapshot.valid[0]?.event_id).toBe('archive:T-ARXIV-01-C1:score');

    // 直接验证 ReplayAdapter 计数与 source_url 完整保留
    const h = createHarness();
    const ingested: { source: string; downgrade?: string; eventId: string }[] = [];
    const spySink: AdapterSink = {
      ingestRaw: () => ({ kind: 'unparseable', error: { path: '$', reason: 'not_object', rawPreview: '' } }),
      ingestParsed: (event, source, opts) => {
        ingested.push({ source, downgrade: opts?.downgrade, eventId: event.event_id });
        return { kind: 'stored', record: { seq: 1, receivedAt: 0, dataSource: source, event }, routedTo: 'record_only' };
      },
    };
    let adapterResult: { emitted: number; duplicateSkipped: number; invalidSkipped: number } | null = null;
    const adapter = new ReplayAdapter({
      scheduler: h.time,
      intervalMs: 100,
      sink: spySink,
      onDone: (r) => {
        adapterResult = r;
      },
    });
    expect(adapter.play(precheck.snapshot)).toBe(true);
    h.time.advance(100);
    expect(adapterResult).toEqual({ emitted: 1, duplicateSkipped: 0, invalidSkipped: 0 });
    expect(ingested).toEqual([{ source: 'replay', downgrade: undefined, eventId: 'archive:T-ARXIV-01-C1:score' }]);

    // 经 createHearthEngine 完整流程验证
    h.setSnapshot(rawSnapshot);
    const engine = h.create();
    engine.setConnectionMode('REPLAY');
    await flushPromises();
    expect(engine.getSnapshot().connection.replayAvailable).toBe(true);

    engine.playDataset();
    h.time.advance(5_000);
    const snap = engine.getSnapshot();
    expect(snap.archive).toHaveLength(1);
    const rec = snap.archive[0]!;
    expect(rec.dataSource).toBe('replay');
    expect(rec.downgrade).toBeUndefined();
    expect(rec.event.event_id).toBe('archive:T-ARXIV-01-C1:score');
    expect(rec.event.artifact?.candidate_id).toBe('T-ARXIV-01-C1');
    expect(rec.event.artifact?.verdict).toBe('pending');
    expect(rec.event.artifact?.source_url).toBe('https://arxiv.org/abs/2610.37398');

    expect(snap.archive.some((r) => r.dataSource === 'live')).toBe(false);
    expect(snap.archive.some((r) => r.dataSource === 'test')).toBe(false);
    expect(snap.archive.some((r) => r.event.artifact?.verdict === 'accepted' || r.event.artifact?.verdict === 'rejected')).toBe(false);

    const summaries = snap.systemLog.filter((x) => x.kind === 'replay_summary');
    expect(summaries).toHaveLength(1);
    if (summaries[0]?.kind === 'replay_summary') {
      expect(summaries[0].emitted).toBe(1);
      expect(summaries[0].invalidSkipped).toBe(0);
      expect(summaries[0].duplicateSkipped).toBe(0);
    }
    engine.dispose();
  });

  it('grok.sleep 合法登记但不介入任何事件演出脚本与 StagedCharacter', () => {
    expect(CHARACTER_STATES.grok).toEqual(['grok.sleep']);
    expect(CHARACTER_STATES.claude).toEqual(['claude.reading', 'claude.think', 'claude.lower_book', 'claude.opinion']);
    expect(ALL_CHARACTER_STATES).toContain('grok.sleep');
    expect(Object.keys(DEFAULT_BOARD).sort()).toEqual(['claude', 'fish', 'imp', 'penguin']);

    for (const type of EVENT_TYPES) {
      const rec: ArchiveRecord = {
        seq: 1,
        receivedAt: 0,
        dataSource: 'test',
        event: {
          event_id: `test-${type}`,
          type,
          timestamp: '2026-11-20T09:00:00Z',
        },
      };
      for (const withIntro of [false, true]) {
        const script = scriptFor(rec, { withIntro });
        for (const step of script.steps) {
          expect(step.character as string).not.toBe('grok');
          expect(step.pose.state as string).not.toBe('grok.sleep');
        }
        const after = applyScript(DEFAULT_BOARD, script);
        expect(Object.keys(after).sort()).toEqual(['claude', 'fish', 'imp', 'penguin']);
      }
    }
  });

  it('GPT 验收用例：专注期收两条不同 event_id、断线重连后重投第一条、休息时按原序各演一次且拒稿保留档案', () => {
    const h = createHarness();
    const e = h.create();
    e.setConnectionMode('LIVE');
    e.setPomodoroMode('focus');

    const es1 = h.eventSources[0];
    expect(es1).toBeDefined();
    es1!.open();

    const ev1 = {
      event_id: 'live-focus-1',
      type: 'review.started' as const,
      timestamp: '2026-11-21T10:00:00Z',
      artifact: {
        run_id: 'R-LIVE-1',
        candidate_id: 'C-1',
        title: 'Live candidate 1',
        summary: 'Summary 1',
        source_url: 'https://example.org/c1',
        verdict: 'pending' as const,
        verdict_reason: 'Under review',
        timestamp: '2026-11-21T10:00:00Z',
        is_replay: false,
      },
    };
    const ev2 = {
      event_id: 'live-focus-2',
      type: 'review.rejected' as const,
      timestamp: '2026-11-21T10:00:05Z',
      artifact: {
        run_id: 'R-LIVE-1',
        candidate_id: 'C-2',
        title: 'Live candidate 2',
        summary: 'Summary 2',
        source_url: 'https://example.org/c2',
        verdict: 'rejected' as const,
        verdict_reason: 'Out of scope',
        timestamp: '2026-11-21T10:00:05Z',
        is_replay: false,
      },
    };

    es1!.dispatch('message', JSON.stringify(ev1));
    es1!.dispatch('message', JSON.stringify(ev2));
    expect(e.getSnapshot().pending.map((p) => p.eventId)).toEqual(['live-focus-1', 'live-focus-2']);
    expect(e.getSnapshot().current).toBeNull();

    // 断线 -> 小z狐守炉 -> 重连 -> 重投第一条（去重）
    es1!.error();
    expect(e.getSnapshot().fox).toBe('fox.guard_hearth');
    e.reconnectLive();
    const es2 = h.eventSources[h.eventSources.length - 1]!;
    es2.open();
    expect(e.getSnapshot().fox).toBe('fox.sleep_aside');
    es2.dispatch('message', JSON.stringify(ev1));
    expect(e.getSnapshot().pending.map((p) => p.eventId)).toEqual(['live-focus-1', 'live-focus-2']);

    // 切到休息：两条按原序各只演一次，拒稿燃烧后仍保留在档案中
    const playedOrder: string[] = [];
    let lastId: string | null = null;
    const unsub = e.subscribe(() => {
      const id = e.getSnapshot().current?.eventId ?? null;
      if (id && id !== lastId) playedOrder.push(id);
      lastId = id;
    });
    e.setPomodoroMode('short_break');
    h.time.advance(15_000);
    unsub();

    expect(playedOrder).toEqual(['live-focus-1', 'live-focus-2']);
    expect(e.getSnapshot().played.has('live-focus-1')).toBe(true);
    expect(e.getSnapshot().played.has('live-focus-2')).toBe(true);
    const rejected = e.getSnapshot().archive.find((r) => r.event.event_id === 'live-focus-2');
    expect(rejected?.event.artifact?.verdict).toBe('rejected');
    expect(rejected?.event.artifact?.verdict_reason).toBe('Out of scope');
    e.dispose();
  });

  it('Requirement 1.2：App（主厅与档案室）与 ArchiveCatalog 不包含任何自由文本 <input>', () => {
    const h = createHarness();
    const engine = h.create();
    const loader = new AssetLoader({
      loadImage: () => new Promise(() => {}),
      fetchJson: () => new Promise(() => {}),
      fetchText: () => new Promise(() => {}),
      setTimeout: (fn, ms) => h.time.setTimeout(fn, ms),
      clearTimeout: (handle) => h.time.clearTimeout(handle as number),
      warn: () => {},
    });
    const validity = validateManifest(manifestEntries());

    const mainHtml = renderToStaticMarkup(
      <I18nProvider initialLang="zh-CN" onPersist={() => {}}>
        <EngineProvider engine={engine}>
          <AssetProvider loader={loader} validity={validity}>
            <App calibrate={false} showReference={false} />
          </AssetProvider>
        </EngineProvider>
      </I18nProvider>,
    );
    expect(mainHtml).not.toMatch(/<input[\s>]/i);

    engine.requestScene('archive');
    h.time.advance(1000);
    const archiveHtml = renderToStaticMarkup(
      <I18nProvider initialLang="zh-CN" onPersist={() => {}}>
        <EngineProvider engine={engine}>
          <AssetProvider loader={loader} validity={validity}>
            <App calibrate={false} showReference={false} />
          </AssetProvider>
        </EngineProvider>
      </I18nProvider>,
    );
    expect(archiveHtml).toContain('data-archive-catalog');
    expect(archiveHtml).not.toMatch(/<input[\s>]/i);

    const catalogHtml = renderToStaticMarkup(
      <I18nProvider initialLang="en" onPersist={() => {}}>
        <EngineProvider engine={engine}>
          <UiProvider>
            <ArchiveCatalog />
          </UiProvider>
        </EngineProvider>
      </I18nProvider>,
    );
    expect(catalogHtml).toContain('data-archive-catalog');
    expect(catalogHtml).not.toMatch(/<input[\s>]/i);

    // 静态扫描所有 TSX 组件源码，确保没有任何自由文本 <input>
    const srcRoot = path.resolve(process.cwd(), 'src');
    const walkTsx = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walkTsx(full);
        return entry.name.endsWith('.tsx') ? [full] : [];
      });
    for (const file of walkTsx(srcRoot)) {
      const code = fs.readFileSync(file, 'utf8');
      if (file.endsWith('ArchiveCatalog.tsx') || file === path.join(srcRoot, 'desktop', 'ArchiveFolio.tsx')) {
        // Desktop-only local filtering, not a task composer. Web scene and the
        // default catalog above must still render no input.
        expect(code.match(/<input\b/g)?.length).toBe(1);
        expect(code).toContain('type="search"');
        expect(code).not.toMatch(/<form\b/i);
      } else if(file===path.join(srcRoot,'desktop','HearthMonitorPage.tsx')){
        expect(code.match(/<input\b/g)?.length).toBe(2);
        expect(code).toContain('type="search"');
        expect(code).toContain('type="url"');
        expect(code).not.toMatch(/<form\b/i);
      } else if(file===path.join(srcRoot,'desktop','TaskTrail.tsx')){
        // Desktop-only local archive metadata (rename). No task composer or form.
        expect(code.match(/<input\b/g)?.length).toBe(1);
        expect(code).toContain('data-task-title');
        expect(code).not.toMatch(/<form\b/i);
      } else expect(code).not.toMatch(/<input\b/i);
    }

    const grokUrl = runtimeUrl(ASSET_SOURCES['src.grok.sleep' satisfies AssetSourceId].path);
    expect(grokUrl).toBe('/assets/characters/grok/sleep-clean.png');

    engine.dispose();
  });
});
