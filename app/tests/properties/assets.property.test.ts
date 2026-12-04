import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ASSET_SOURCES, frameUrls, runtimeUrl, type AssetSourceId } from '../../src/assets/asset-sources';
import { ARCHIVE, DRAGON_WAKE_NEST_MAPPING } from '../../src/assets/layout';
import type { LoadStatus, SourceInfo } from '../../src/assets/loader';
import { validateManifest, type SlotValidity } from '../../src/assets/manifest-validate';
import { resolveRender, resolveSceneLayer } from '../../src/assets/resolve';
import { SCENE_LAYER_SLOTS, STATE_BINDINGS, bindingFor, manifestEntries } from '../../src/assets/state-bindings';
import { ALL_CHARACTER_STATES } from '../../src/engine/characters/states';

const SOURCE_IDS = Object.keys(ASSET_SOURCES) as AssetSourceId[];
const STATUSES: LoadStatus[] = ['idle', 'loading', 'ok', 'missing', 'timeout', 'size_mismatch', 'descriptor_invalid'];

function infoFor(id: AssetSourceId, status: LoadStatus): SourceInfo {
  if (status !== 'ok') return { status };
  const src = ASSET_SOURCES[id];
  if (src.kind === 'cels' && src.cels) {
    const urls = frameUrls(src);
    const celFrames = urls.map((url, i) => ({
      url,
      x: src.cels!.origin.x + i,
      y: src.cels!.origin.y,
      w: 100,
      h: 100,
    }));
    return {
      status,
      size: src.cels.canvas,
      cells: [{ x: 0, y: 0, w: src.cels.canvas.w, h: src.cels.canvas.h }],
      frameUrls: urls,
      celFrames,
    };
  }
  const size = src.expectedSize ?? { w: 100, h: 100 };
  const cells = Array.from({ length: 16 }, (_, i) => ({ x: i, y: 0, w: 10, h: 10 }));
  return src.kind === 'frames' ? { status, size, cells, frameUrls: frameUrls(src) } : { status, size, cells };
}

const arbStatusMap = fc.record(
  Object.fromEntries(SOURCE_IDS.map((id) => [id, fc.constantFrom(...STATUSES)])) as Record<AssetSourceId, fc.Arbitrary<LoadStatus>>,
);
const arbValidity = fc.record(
  Object.fromEntries(
    [...STATE_BINDINGS.map((b) => b.slotId), ...SCENE_LAYER_SLOTS.map((s) => s.slotId)].map((id) => [
      id,
      fc.constantFrom<SlotValidity>('ok', 'ok', 'ok', 'duplicate_id', 'invalid_path'),
    ]),
  ) as Record<string, fc.Arbitrary<SlotValidity>>,
);

describe('素材层', () => {
  it('清单：每个角色状态与场景图层恰好一个挂载位、slotId 唯一、路径合法（Requirement 2.1）', () => {
    expect(STATE_BINDINGS.map((b) => b.state).sort()).toStrictEqual([...ALL_CHARACTER_STATES].sort());
    const entries = manifestEntries();
    expect(new Set(entries.map((e) => e.slotId)).size).toBe(entries.length);
    const validity = validateManifest(entries);
    for (const v of validity.values()) expect(v).toBe('ok');
  });

  // Feature: hearth-of-ideas-web-prototype, Property 32: 素材绑定诚实性
  it('Property 32: 素材绑定诚实性（Validates: Requirements 1.8, 2.2, 2.3, 2.4, 2.5）', () => {
    // 所有 Asset_Source 路径都不包含 reference/ 或 __calibration__
    for (const src of Object.values(ASSET_SOURCES)) {
      expect(src.path.startsWith('public/assets/')).toBe(true);
      expect(src.path.includes('reference/')).toBe(false);
      expect(src.path.includes('__calibration__')).toBe(false);
      for (const u of frameUrls(src)) expect(u.includes('reference/')).toBe(false);
    }
    fc.assert(
      fc.property(arbStatusMap, arbValidity, (statuses, validityObj) => {
        const lookup = (id: AssetSourceId) => infoFor(id, statuses[id]);
        const validity = new Map(Object.entries(validityObj));
        for (const b of STATE_BINDINGS) {
          const r = resolveRender(b, lookup, validity);
          const src = ASSET_SOURCES[b.sourceId];
          const own = new Set<string>([runtimeUrl(src.path), ...frameUrls(src)]);
          if (b.motion) for (const u of frameUrls(ASSET_SOURCES[b.motion.sourceId])) own.add(u);
          const status = statuses[b.sourceId];
          if (validity.get(b.slotId) !== 'ok') {
            expect(r).toStrictEqual({ kind: 'pose_placeholder', slotId: b.slotId, character: b.character, state: b.state, box: b.box });
          } else if (status === 'idle' || status === 'loading') {
            expect(r.kind).toBe('loading');
          } else if (status !== 'ok') {
            expect(r).toStrictEqual({ kind: 'pose_placeholder', slotId: b.slotId, character: b.character, state: b.state, box: b.box });
          } else if (src.kind === 'cels') {
            expect(r.kind).toBe('cels');
          } else if (src.kind === 'frames') {
            expect(r.kind).toBe('sequence');
          } else if (b.motion) {
            const motionOk = statuses[b.motion.sourceId] === 'ok' && b.motion.placement !== 'nest_mapping_tbd';
            expect(r.kind).toBe(motionOk ? 'sequence' : 'motion_placeholder');
          } else {
            expect(r.kind).toBe('sprite');
          }
          // 输出中的每个 URL 都来自该绑定自身的源
          const urls: string[] = [];
          if (r.kind === 'sprite') urls.push(r.url);
          if (r.kind === 'cels') urls.push(...r.celFrames.map((f) => f.url));
          if (r.kind === 'motion_placeholder') urls.push(r.base.url);
          if (r.kind === 'sequence') urls.push(r.base.url, ...r.frameUrls);
          for (const u of urls) expect(own.has(u)).toBe(true);
          // dragon.awake 已完成睡窝映射校准：ok 时为 sequence，使用 DRAGON_WAKE_NEST_MAPPING（绝不套用 (530,352)），且隐藏静态睡姿底图
          if (b.state === 'dragon.awake' && validity.get(b.slotId) === 'ok' && status === 'ok' && statuses[b.motion!.sourceId] === 'ok') {
            expect(r.kind).toBe('sequence');
            if (r.kind === 'sequence') {
              expect(r.placement).toStrictEqual({ x: DRAGON_WAKE_NEST_MAPPING.x, y: DRAGON_WAKE_NEST_MAPPING.y });
              expect(r.placement).not.toStrictEqual({ x: ARCHIVE.scrollOverlay.x, y: ARCHIVE.scrollOverlay.y });
              expect(r.scale).toBe(DRAGON_WAKE_NEST_MAPPING.scale);
              expect(r.hideSprite).toBe(true);
            }
          }
        }
        for (const s of SCENE_LAYER_SLOTS) {
          const r = resolveSceneLayer(s, lookup, validity);
          if (r.kind === 'image') expect(r.url).toBe(runtimeUrl(ASSET_SOURCES[s.sourceId].path));
          if (validity.get(s.slotId) !== 'ok') expect(r.kind).toBe('scene_placeholder');
        }
      }),
    );
  });

  it('已校准绑定核对：dragon.awake、dragon.pull/read/read_hold 与 grok.sleep', () => {
    const allOk = (id: AssetSourceId) => infoFor(id, 'ok');
    const validity = new Map(manifestEntries().map((e) => [e.slotId, 'ok' as SlotValidity]));

    const wake = resolveRender(bindingFor('dragon.awake'), allOk, validity);
    expect(wake.kind).toBe('sequence');
    if (wake.kind === 'sequence') {
      expect(wake.placement).toStrictEqual({ x: DRAGON_WAKE_NEST_MAPPING.x, y: DRAGON_WAKE_NEST_MAPPING.y });
      expect(wake.placement).not.toStrictEqual({ x: 530, y: 352 });
      expect(wake.scale).toBe(DRAGON_WAKE_NEST_MAPPING.scale);
      expect(wake.hideSprite).toBe(true);
      expect(wake.swapBaseTo).toBeUndefined();
    }

    for (const state of ['dragon.pull_scroll', 'dragon.read', 'dragon.read_hold'] as const) {
      const r = resolveRender(bindingFor(state), allOk, validity);
      expect(r.kind).toBe('sequence');
      if (r.kind === 'sequence') {
        expect(r.placement).toStrictEqual({ x: 530, y: 352 });
        expect(r.swapBaseTo).toBe('src.room.archive_no_left_basket');
        expect(r.hideSprite).toBe(true);
      }
    }

    const grokBinding = bindingFor('grok.sleep');
    expect(grokBinding.sourceId).toBe('src.grok.sleep');
    expect(ASSET_SOURCES['src.grok.sleep'].path).toBe('public/assets/characters/grok/sleep-clean.png');
    const grokRender = resolveRender(grokBinding, allOk, validity);
    expect(grokRender.kind).toBe('sprite');
    if (grokRender.kind === 'sprite') {
      expect(grokRender.url).toBe('/assets/characters/grok/sleep-clean.png');
    }
  });

  // Feature: hearth-of-ideas-web-prototype, Property 31: 素材清单校验
  it('Property 31: 素材清单校验（Validates: Requirements 2.8）', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            slotId: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
            path: fc.oneof(fc.constant('public/assets/x.png'), fc.constant('assets/x.png'), fc.constant('public/assets/../reference/f.png')),
          }),
          { maxLength: 8 },
        ),
        (slots) => {
          const warnings: string[] = [];
          const v = validateManifest(slots, (m) => warnings.push(m));
          for (const s of slots) {
            const dup = slots.filter((x) => x.slotId === s.slotId).length > 1;
            const first = slots.find((x) => x.slotId === s.slotId);
            const expected: SlotValidity = dup
              ? 'duplicate_id'
              : first && first.path.startsWith('public/assets/') && !first.path.includes('..')
                ? 'ok'
                : 'invalid_path';
            expect(v.get(s.slotId)).toBe(expected);
          }
          expect(warnings.length).toBe([...v.values()].filter((x) => x !== 'ok').length);
        },
      ),
    );
  });
});
