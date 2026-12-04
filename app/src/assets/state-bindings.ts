// State_Binding 与场景图层挂载位，即 Asset_Manifest（design：状态绑定表）。
// 诚实描绘规则：一个绑定只使用确实描绘该动作的帧或姿态；在已认可的姿态上叠加 CSS 动作、程序化 VFX 与纸张道具是允许的；
// 没有素材的姿态显示姿态占位；姿态有素材而长动作序列尚未 runtime 导入并校验时，保留真实姿态并显示动作占位徽标。

import type { CharacterId, CharacterStateId, PropId, VfxId } from '../engine/characters/states';
import type { SceneId } from '../engine/types';
import { ASSET_SOURCES, type AssetSourceId } from './asset-sources';
import {
  ARCHIVE,
  CLAUDE_CHAIR,
  DRAGON_NEST,
  DRAGON_WAKE_NEST_MAPPING,
  FISH_FALL_ROLL,
  FISH_REST_BUBBLE_AT,
  FISH_REST_SEATED,
  FISH_TAP_PEACE,
  FOX_ASIDE,
  FOX_GUARD,
  GROK_CUSHION,
  IMP_BOX,
  IMP_IDLE_PLACEMENT,
  IMP_LEFT_PLACEMENT,
  IMP_RIGHT_PLACEMENT,
  PENGUIN_SEAT,
  placementBox,
  type RoomBox,
  type RoomPoint,
  type SpritePlacement,
} from './layout';

export type CssMotionId =
  | 'breathe'
  | 'doze'
  | 'leave_up'
  | 'lift'
  | 'nod'
  | 'lean_toss'
  | 'stamp_bob'
  | 'tilt'
  | 'hop'
  | 'sway'
  | 'shrug'
  | 'droop'
  | 'curl';

export type LayerId = 'characters' | 'behind_occluder';

export interface MotionBinding {
  sourceId: AssetSourceId;
  /** 'nest_mapping_tbd'：wake 的单独睡窝映射未校准，不得套用睡姿坐标 */
  placement: RoomPoint | 'nest_mapping_tbd';
  scale?: number;
  swapBaseTo?: AssetSourceId;
  hideSprite: boolean | 'tbd';
  holdLastFrame?: boolean;
}

export interface StateBinding {
  /** Asset_Slot 标识，清单内唯一 */
  slotId: string;
  character: CharacterId;
  state: CharacterStateId;
  purpose: string;
  sourceId: AssetSourceId;
  /** 使用的 cell 序号（atlas / rig） */
  cells?: readonly number[];
  fps?: number;
  loop?: boolean;
  /** 水平镜像绘制（用于右侧朝向壁炉的扶手椅角色） */
  flipX?: boolean;
  /** 放置方式；fitBox 表示素材尺寸未知，按挂载位框等比放入 */
  placement: SpritePlacement | { fitBox: RoomBox };
  box: RoomBox;
  layer: LayerId;
  /** 小肥鱼烟囱入场：沿路径移动，前段位于壁炉遮挡层之后 */
  entrance?: boolean;
  css?: readonly CssMotionId[];
  vfx?: readonly VfxId[];
  props?: readonly PropId[];
  motion?: MotionBinding;
  /** 随姿态常驻的程序化小效果（例如睡眠泡泡），at 为 cell 内坐标（源图像素），跟随精灵一起呼吸 */
  ambient?: readonly { kind: 'sleep_bubble'; at: RoomPoint }[];
  /** 预留挂载位：本轮不接入状态机 */
  reserved?: boolean;
}

export interface SceneLayerSlot {
  slotId: string;
  scene: SceneId;
  layerName: string;
  sourceId: AssetSourceId;
  purpose: string;
}

const FALL_ROLL_ALL = Array.from({ length: 16 }, (_, i) => i);

function sprite(placement: SpritePlacement): { placement: SpritePlacement; box: RoomBox } {
  return { placement, box: placementBox(placement) };
}

export const STATE_BINDINGS: readonly StateBinding[] = [
  // ---------------------------------------------------------------- 小肥鱼
  {
    slotId: 'slot.fish.idle',
    character: 'fish',
    state: 'fish.idle',
    purpose: '壁炉左前方坐着打盹：轻微呼吸 + 睡眠泡泡（旧版透明坐姿；冰棍待机无素材，见 design 第 c 项）',
    sourceId: 'src.fish.rest_seated',
    ...sprite(FISH_REST_SEATED),
    layer: 'characters',
    css: ['doze'],
    ambient: [{ kind: 'sleep_bubble', at: FISH_REST_BUBBLE_AT }],
  },
  {
    slotId: 'slot.fish.leaving',
    character: 'fish',
    state: 'fish.leaving',
    purpose: '挥手后向烟囱方向上移并淡出（research.started）',
    sourceId: 'src.fish.tap_peace',
    cells: [2, 4],
    fps: 4,
    loop: true,
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['leave_up'],
  },
  {
    slotId: 'slot.fish.batch-entrance',
    character: 'fish',
    state: 'fish.batch_entrance',
    purpose: '缓冲开闸时从烟囱倒栽葱滑入（fall-roll 16 帧 @12fps）',
    sourceId: 'src.fish.fall_roll',
    cells: FALL_ROLL_ALL,
    fps: 12,
    loop: false,
    ...sprite(FISH_FALL_ROLL),
    layer: 'characters',
    entrance: true,
  },
  {
    slotId: 'slot.fish.entrance-manuscript',
    character: 'fish',
    state: 'fish.entrance_manuscript',
    purpose: '研究完成：滑入后停在末帧站姿，手持手稿道具',
    sourceId: 'src.fish.fall_roll',
    cells: FALL_ROLL_ALL,
    fps: 12,
    loop: false,
    ...sprite(FISH_FALL_ROLL),
    layer: 'characters',
    entrance: true,
    props: ['paper.manuscript'],
  },
  {
    slotId: 'slot.fish.entrance-empty-handed',
    character: 'fish',
    state: 'fish.entrance_empty_handed',
    purpose: '研究失败：滑入后不持纸，头顶一小团灰烟',
    sourceId: 'src.fish.fall_roll',
    cells: FALL_ROLL_ALL,
    fps: 12,
    loop: false,
    ...sprite(FISH_FALL_ROLL),
    layer: 'characters',
    entrance: true,
    vfx: ['smoke'],
  },
  {
    slotId: 'slot.fish.handover',
    character: 'fish',
    state: 'fish.handover',
    purpose: '举手递出手稿（review.started）',
    sourceId: 'src.fish.tap_peace',
    cells: [1],
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
  },
  {
    slotId: 'slot.fish.tap-pot',
    character: 'fish',
    state: 'fish.tap_pot',
    purpose: '敲头顶铁锅冒蒸汽（帧选择待校准）',
    sourceId: 'src.fish.tap_peace',
    cells: [2, 3],
    fps: 4,
    loop: true,
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    vfx: ['steam'],
  },
  {
    slotId: 'slot.fish.celebrate',
    character: 'fish',
    state: 'fish.celebrate',
    purpose: '欢呼与比耶（review.accepted）',
    sourceId: 'src.fish.tap_peace',
    cells: [5, 6, 7],
    fps: 6,
    loop: true,
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['hop'],
    vfx: ['sparkle'],
  },
  {
    slotId: 'slot.fish.searched-empty',
    character: 'fish',
    state: 'fish.searched_empty',
    purpose: '搜索完成、未找到结果：站姿 + 空网图标（不是失败）',
    sourceId: 'src.fish.tap_peace',
    cells: [0],
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['shrug'],
    vfx: ['icon.empty'],
  },
  {
    slotId: 'slot.fish.blocked-gate',
    character: 'fish',
    state: 'fish.blocked_gate',
    purpose: '被登录或验证码拦截：站姿 + 锁图标（不是失败）',
    sourceId: 'src.fish.tap_peace',
    cells: [0],
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['sway'],
    vfx: ['icon.lock'],
  },
  {
    slotId: 'slot.fish.timed-out',
    character: 'fish',
    state: 'fish.timed_out',
    purpose: '超时或状态不明：站姿 + 沙漏图标（不是失败）',
    sourceId: 'src.fish.tap_peace',
    cells: [0],
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['droop'],
    vfx: ['icon.hourglass'],
  },
  {
    slotId: 'slot.fish.chimney-return',
    character: 'fish',
    state: 'fish.chimney_return',
    purpose:
      '屋顶返场：倒置主厅里从壁炉头朝下冲出、铁锅先着地、扶锅站直、屋子回正（同一图集的 fall-roll 与 tap-peace 帧，由 ChimneyReturnFish 按时间轴选帧）',
    sourceId: 'src.fish.fall_roll',
    cells: FALL_ROLL_ALL,
    ...sprite(FISH_FALL_ROLL),
    layer: 'characters',
  },
  {
    slotId: 'slot.fish.back-manuscript',
    character: 'fish',
    state: 'fish.back_manuscript',
    purpose: '返场后站在待机位、手持手稿（research.completed）',
    sourceId: 'src.fish.fall_roll',
    cells: [13],
    ...sprite(FISH_FALL_ROLL),
    layer: 'characters',
    props: ['paper.manuscript'],
  },
  {
    slotId: 'slot.fish.back-empty-handed',
    character: 'fish',
    state: 'fish.back_empty_handed',
    purpose: '返场后空手站着、头顶一小团灰烟（research.failed）',
    sourceId: 'src.fish.tap_peace',
    cells: [0],
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    css: ['droop'],
    vfx: ['smoke'],
  },
  {
    slotId: 'slot.fish.idle-popsicle',
    character: 'fish',
    state: 'fish.idle_popsicle',
    purpose: '舔草莓冰棍待机：素材与需求确认后再接入',
    sourceId: 'src.fish.idle_popsicle',
    ...sprite(FISH_TAP_PEACE),
    layer: 'characters',
    reserved: true,
  },
  // ---------------------------------------------------------------- 大葱企鹅（左窗红椅，rig 未校准 → #2 整图）
  {
    slotId: 'slot.penguin.doze',
    character: 'penguin',
    state: 'penguin.doze',
    purpose: '红椅上打盹',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['breathe'],
  },
  {
    slotId: 'slot.penguin.receive',
    character: 'penguin',
    state: 'penguin.receive',
    purpose: '抬头接过手稿（只有闭眼美术，全程闭眼）',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['lift'],
    props: ['paper.manuscript'],
  },
  {
    slotId: 'slot.penguin.approve-shelve',
    character: 'penguin',
    state: 'penguin.approve_shelve',
    purpose: '点头两次，手稿飞入右侧书架',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['nod'],
  },
  {
    slotId: 'slot.penguin.toss-burn',
    character: 'penguin',
    state: 'penguin.toss_burn',
    purpose: '把手稿从红椅扔进炉膛（Burn_Effect 只是视觉，档案保留）',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['lean_toss'],
  },
  {
    slotId: 'slot.penguin.stamp-return',
    character: 'penguin',
    state: 'penguin.stamp_return',
    purpose: '盖红色修订章并退回手稿',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['stamp_bob'],
    vfx: ['stamp'],
  },
  {
    slotId: 'slot.penguin.review-blocked',
    character: 'penguin',
    state: 'penguin.review_blocked',
    purpose: '审稿受阻：歪头，手稿留在膝上（不是拒稿，不烧纸）',
    sourceId: 'src.penguin.rig',
    cells: [2],
    ...sprite(PENGUIN_SEAT),
    layer: 'behind_occluder',
    css: ['tilt'],
    vfx: ['icon.pause'],
    props: ['paper.manuscript'],
  },
  // ---------------------------------------------------------------- 契约小恶魔（已校准透明 cels.tsv 帧序列）
  {
    slotId: 'slot.imp.doze',
    character: 'imp',
    state: 'imp.doze',
    purpose: '阴影里打盹（idle 6 帧 @5fps）',
    sourceId: 'src.imp.doze',
    fps: 5,
    loop: true,
    placement: IMP_IDLE_PLACEMENT,
    box: IMP_BOX,
    layer: 'characters',
  },
  {
    slotId: 'slot.imp.license-risk',
    character: 'imp',
    state: 'imp.license_risk',
    purpose: '发现授权风险（left 97 帧 @24fps + 红色契约波浪线）',
    sourceId: 'src.imp.license_risk',
    fps: 24,
    loop: false,
    placement: IMP_LEFT_PLACEMENT,
    box: IMP_BOX,
    layer: 'characters',
  },
  {
    slotId: 'slot.imp.no-conflict',
    character: 'imp',
    state: 'imp.no_conflict',
    purpose: '未发现授权冲突（right 97 帧 @24fps + 绿色火漆印）',
    sourceId: 'src.imp.no_conflict',
    fps: 24,
    loop: false,
    placement: IMP_RIGHT_PLACEMENT,
    box: IMP_BOX,
    layer: 'characters',
  },
  {
    slotId: 'slot.imp.undetermined',
    character: 'imp',
    state: 'imp.undetermined',
    purpose: '授权无法判断（left 97 帧 @18fps + 灰色问号）',
    sourceId: 'src.imp.undetermined',
    fps: 18,
    loop: false,
    placement: IMP_LEFT_PLACEMENT,
    box: IMP_BOX,
    layer: 'characters',
  },
  // ---------------------------------------------------------------- Grok（左桌旁紫色坐垫，不响应研究事件）
  {
    slotId: 'slot.grok.sleep',
    character: 'grok',
    state: 'grok.sleep',
    purpose: '左桌旁紫色坐垫上打盹',
    sourceId: 'src.grok.sleep',
    ...sprite(GROK_CUSHION),
    layer: 'characters',
    css: ['breathe'],
  },
  // ---------------------------------------------------------------- Claude 大小姐（右侧书架前红金扶手椅，独立审稿人）
  {
    slotId: 'slot.claude.reading',
    character: 'claude',
    state: 'claude.reading',
    purpose: '右侧扶手椅静静阅读待机（49 帧 @12fps 循环）',
    sourceId: 'src.claude.reading',
    fps: 12,
    loop: true,
    flipX: true,
    ...sprite(CLAUDE_CHAIR),
    layer: 'characters',
  },
  {
    slotId: 'slot.claude.think',
    character: 'claude',
    state: 'claude.think',
    purpose: '审稿开始：持稿思考（49 帧 @12fps）',
    sourceId: 'src.claude.think',
    fps: 12,
    loop: false,
    flipX: true,
    ...sprite(CLAUDE_CHAIR),
    layer: 'characters',
  },
  {
    slotId: 'slot.claude.lower-book',
    character: 'claude',
    state: 'claude.lower_book',
    purpose: '审稿受阻/收尾：合书放回腿上（49 帧 @12fps）',
    sourceId: 'src.claude.lower_book',
    fps: 12,
    loop: false,
    flipX: true,
    ...sprite(CLAUDE_CHAIR),
    layer: 'characters',
  },
  {
    slotId: 'slot.claude.opinion',
    character: 'claude',
    state: 'claude.opinion',
    purpose: '审稿表态：举手发言提出意见（49 帧 @12fps）',
    sourceId: 'src.claude.opinion',
    fps: 12,
    loop: false,
    flipX: true,
    ...sprite(CLAUDE_CHAIR),
    layer: 'characters',
  },
  // ---------------------------------------------------------------- 小z狐
  {
    slotId: 'slot.fox.sleep-aside',
    character: 'fox',
    state: 'fox.sleep_aside',
    purpose: '平时在右侧地毯边睡觉，不挡壁炉',
    sourceId: 'src.fox.sleep',
    ...sprite(FOX_ASIDE),
    layer: 'characters',
    css: ['breathe'],
  },
  {
    slotId: 'slot.fox.guard-hearth',
    character: 'fox',
    state: 'fox.guard_hearth',
    purpose: 'LIVE 断线：同一素材移到炉膛正前方，挡住部分火光；木牌是 HTML 按钮',
    sourceId: 'src.fox.sleep',
    ...sprite(FOX_GUARD),
    layer: 'characters',
    css: ['curl'],
  },
  // ---------------------------------------------------------------- 小肥龙（已交付并校准 wake / pull / read 帧序列）
  {
    slotId: 'slot.dragon.doze',
    character: 'dragon',
    state: 'dragon.doze',
    purpose: '书窝里睡觉',
    sourceId: 'src.dragon.sleep',
    ...sprite(DRAGON_NEST),
    layer: 'characters',
    css: ['breathe'],
  },
  {
    slotId: 'slot.dragon.awake',
    character: 'dragon',
    state: 'dragon.awake',
    purpose: '进入档案室时醒来抬头（wake 97 帧，已校准睡窝映射）',
    sourceId: 'src.dragon.sleep',
    ...sprite(DRAGON_NEST),
    layer: 'characters',
    motion: {
      sourceId: 'src.dragon.wake',
      placement: { x: DRAGON_WAKE_NEST_MAPPING.x, y: DRAGON_WAKE_NEST_MAPPING.y },
      scale: DRAGON_WAKE_NEST_MAPPING.scale,
      hideSprite: true,
      holdLastFrame: true,
    },
  },
  {
    slotId: 'slot.dragon.pull-scroll',
    character: 'dragon',
    state: 'dragon.pull_scroll',
    purpose: '抽卷轴（pull 97 帧，原点 530,352，换去左筐底图）',
    sourceId: 'src.dragon.sleep',
    ...sprite(DRAGON_NEST),
    layer: 'characters',
    motion: {
      sourceId: 'src.dragon.pull',
      placement: { x: ARCHIVE.scrollOverlay.x, y: ARCHIVE.scrollOverlay.y },
      scale: 1,
      swapBaseTo: 'src.room.archive_no_left_basket',
      hideSprite: true,
    },
  },
  {
    slotId: 'slot.dragon.read',
    character: 'dragon',
    state: 'dragon.read',
    purpose: '展开看一眼再合上（read 141 帧）',
    sourceId: 'src.dragon.sleep',
    ...sprite(DRAGON_NEST),
    layer: 'characters',
    motion: {
      sourceId: 'src.dragon.read',
      placement: { x: ARCHIVE.scrollOverlay.x, y: ARCHIVE.scrollOverlay.y },
      scale: 1,
      swapBaseTo: 'src.room.archive_no_left_basket',
      hideSprite: true,
    },
  },
  {
    slotId: 'slot.dragon.read-hold',
    character: 'dragon',
    state: 'dragon.read_hold',
    purpose: '抽屉打开期间停在 read 末帧',
    sourceId: 'src.dragon.sleep',
    ...sprite(DRAGON_NEST),
    layer: 'characters',
    motion: {
      sourceId: 'src.dragon.read',
      placement: { x: ARCHIVE.scrollOverlay.x, y: ARCHIVE.scrollOverlay.y },
      scale: 1,
      swapBaseTo: 'src.room.archive_no_left_basket',
      hideSprite: true,
      holdLastFrame: true,
    },
  },
];

export const SCENE_LAYER_SLOTS: readonly SceneLayerSlot[] = [
  { slotId: 'slot.scene.main.base', scene: 'main', layerName: 'base', sourceId: 'src.room.main', purpose: '主屋底图' },
  { slotId: 'slot.scene.archive.base', scene: 'archive', layerName: 'base', sourceId: 'src.room.archive', purpose: '档案室底图（含左筐）' },
  {
    slotId: 'slot.scene.archive.base-no-left-basket',
    scene: 'archive',
    layerName: 'base_no_left_basket',
    sourceId: 'src.room.archive_no_left_basket',
    purpose: '抽卷/阅读叠层配套底图',
  },
  {
    slotId: 'slot.scene.archive.base-no-chest',
    scene: 'archive',
    layerName: 'base_no_chest',
    sourceId: 'src.room.archive_no_chest',
    purpose: '雕花宝箱开合叠层配套去箱底图（与含箱/去左筐底图严格互斥）',
  },
];

const byState = new Map<CharacterStateId, StateBinding>(STATE_BINDINGS.map((b) => [b.state, b]));

export function bindingFor(state: CharacterStateId): StateBinding {
  const b = byState.get(state);
  if (!b) throw new Error(`no binding for ${state}`);
  return b;
}

export function sceneSlot(slotId: string): SceneLayerSlot {
  const s = SCENE_LAYER_SLOTS.find((x) => x.slotId === slotId);
  if (!s) throw new Error(`no scene slot ${slotId}`);
  return s;
}

/** 清单里所有挂载位（角色状态 + 场景图层）及其登记路径，供 validateManifest 使用。 */
export function manifestEntries(): { slotId: string; path: string }[] {
  return [
    ...STATE_BINDINGS.map((b) => ({ slotId: b.slotId, path: ASSET_SOURCES[b.sourceId].path })),
    ...SCENE_LAYER_SLOTS.map((s) => ({ slotId: s.slotId, path: ASSET_SOURCES[s.sourceId].path })),
  ];
}
