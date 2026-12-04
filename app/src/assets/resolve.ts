import type { CharacterId, CharacterStateId } from '../engine/characters/states';
import { ASSET_SOURCES, runtimeUrl, type AssetSourceId, type CelFrame, type CellRect } from './asset-sources';
import type { RoomBox, RoomPoint } from './layout';
import type { SourceInfo } from './loader';
import type { SlotValidity } from './manifest-validate';
import type { SceneLayerSlot, StateBinding } from './state-bindings';

export interface SpriteInstruction {
  kind: 'sprite';
  url: string;
  sheetSize: { w: number; h: number };
  cells: readonly CellRect[];
  fps?: number;
  loop?: boolean;
  binding: StateBinding;
}

export interface CelInstruction {
  kind: 'cels';
  celFrames: readonly CelFrame[];
  fps: number;
  loop: boolean;
  origin: { x: number; y: number };
  canvas: { w: number; h: number };
  binding: StateBinding;
}

export type RenderInstruction =
  | SpriteInstruction
  | CelInstruction
  | {
      kind: 'sequence';
      frameUrls: readonly string[];
      fps: number;
      placement: RoomPoint;
      scale: number;
      loop?: boolean;
      flipX?: boolean;
      swapBaseTo?: AssetSourceId;
      hideSprite: boolean | 'tbd';
      holdLastFrame: boolean;
      base: SpriteInstruction;
    }
  | { kind: 'pose_placeholder'; slotId: string; character: CharacterId; state: CharacterStateId; box: RoomBox }
  | { kind: 'motion_placeholder'; slotId: string; base: SpriteInstruction }
  | { kind: 'loading'; box: RoomBox };

export type SourceLookup = (id: AssetSourceId) => SourceInfo | undefined;

/**
 * 诚实规则的执行点（Requirement 2.2–2.5；Property 32）：
 * - 挂载位无效或源文件不是 ok → 与挂载位同框的姿态占位；
 * - 源可用但 motion 序列不可用（或 wake 的睡窝映射未校准）→ 保留真实姿态并加动作占位徽标；
 * - 只生成指向该绑定自身 sourceId 或 motion.sourceId 的 URL。
 */
export function resolveRender(
  binding: StateBinding,
  lookup: SourceLookup,
  validity: ReadonlyMap<string, SlotValidity>,
): RenderInstruction {
  const placeholder = (): RenderInstruction => ({
    kind: 'pose_placeholder',
    slotId: binding.slotId,
    character: binding.character,
    state: binding.state,
    box: binding.box,
  });
  if ((validity.get(binding.slotId) ?? 'ok') !== 'ok') return placeholder();
  const info = lookup(binding.sourceId);
  if (!info || info.status === 'idle' || info.status === 'loading') return { kind: 'loading', box: binding.box };
  if (info.status !== 'ok' || !info.size || !info.cells) return placeholder();

  const source = ASSET_SOURCES[binding.sourceId];
  if (source.kind === 'cels' && source.cels && info.celFrames) {
    return {
      kind: 'cels',
      celFrames: info.celFrames,
      fps: binding.fps ?? source.cels.fps,
      loop: binding.loop ?? true,
      origin: source.cels.origin,
      canvas: source.cels.canvas,
      binding,
    };
  }

  const cellIndexes = binding.cells ?? [0];
  const cells: CellRect[] = [];
  for (const i of cellIndexes) {
    const c = info.cells[i];
    if (!c) return placeholder();
    cells.push(c);
  }
  const base: SpriteInstruction = {
    kind: 'sprite',
    url: runtimeUrl(source.path),
    sheetSize: info.size,
    cells,
    fps: binding.fps,
    loop: binding.loop,
    binding,
  };
  // 直接以帧序列为主源的角色状态（例如 Claude 大小姐的透明帧序列）
  if (source.kind === 'frames' && source.frames && info.frameUrls) {
    const scale = info.size.w > 0 ? binding.box.w / info.size.w : 1;
    return {
      kind: 'sequence',
      frameUrls: info.frameUrls,
      fps: binding.fps ?? source.frames.fps,
      placement: { x: binding.box.x, y: binding.box.y },
      scale,
      loop: binding.loop === true,
      flipX: binding.flipX === true,
      hideSprite: true,
      holdLastFrame: binding.loop !== true,
      base,
    };
  }
  if (!binding.motion) return base;

  const m = binding.motion;
  const motionInfo = lookup(m.sourceId);
  const motionSource = ASSET_SOURCES[m.sourceId];
  if (
    m.placement === 'nest_mapping_tbd' ||
    !motionInfo ||
    motionInfo.status !== 'ok' ||
    !motionInfo.frameUrls ||
    !motionSource.frames
  ) {
    return { kind: 'motion_placeholder', slotId: binding.slotId, base };
  }
  return {
    kind: 'sequence',
    frameUrls: motionInfo.frameUrls,
    fps: motionSource.frames.fps,
    placement: m.placement,
    scale: m.scale ?? 1,
    swapBaseTo: m.swapBaseTo,
    hideSprite: m.hideSprite,
    holdLastFrame: m.holdLastFrame === true,
    base,
  };
}

export type SceneLayerRender =
  | { kind: 'image'; url: string }
  | { kind: 'scene_placeholder'; slot: SceneLayerSlot }
  | { kind: 'loading' };

export function resolveSceneLayer(
  slot: SceneLayerSlot,
  lookup: SourceLookup,
  validity: ReadonlyMap<string, SlotValidity>,
): SceneLayerRender {
  if ((validity.get(slot.slotId) ?? 'ok') !== 'ok') return { kind: 'scene_placeholder', slot };
  const info = lookup(slot.sourceId);
  if (!info || info.status === 'idle' || info.status === 'loading') return { kind: 'loading' };
  if (info.status !== 'ok') return { kind: 'scene_placeholder', slot };
  return { kind: 'image', url: runtimeUrl(ASSET_SOURCES[slot.sourceId].path) };
}
