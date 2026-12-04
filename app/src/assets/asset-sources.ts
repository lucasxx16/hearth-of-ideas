// Asset_Source 登记（design：素材清单与状态绑定）。
// 路径都在 public/assets/ 下，由 npm run assets:sync 从私有起步包按 sha256 校验后复制；
// 任何路径都不得指向 reference/ 或校准目录（Property 32）。

export type AssetSourceId =
  | 'src.room.main'
  | 'src.room.archive'
  | 'src.room.archive_no_left_basket'
  | 'src.room.archive_no_chest'
  | 'src.fish.fall_roll'
  | 'src.fish.tap_peace'
  | 'src.fish.rest_seated'
  | 'src.fish.idle_popsicle'
  | 'src.penguin.rig'
  | 'src.fox.sleep'
  | 'src.dragon.sleep'
  | 'src.dragon.wake'
  | 'src.dragon.pull'
  | 'src.dragon.read'
  | 'src.dragon.chest_open_end'
  | 'src.dragon.chest_close_end'
  | 'src.imp.doze'
  | 'src.imp.license_risk'
  | 'src.imp.no_conflict'
  | 'src.imp.undetermined'
  | 'src.grok.sleep'
  | 'src.claude.reading'
  | 'src.claude.think'
  | 'src.claude.lower_book'
  | 'src.claude.opinion';

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CelFrame {
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CelSpec {
  dir: AssetPath;
  tsvPath: AssetPath;
  count: number;
  fps: number;
  origin: { x: number; y: number };
  canvas: { w: number; h: number };
}

export type AssetPath = `public/assets/${string}`;

export interface AssetSource {
  id: AssetSourceId;
  path: AssetPath;
  kind: 'image' | 'sheet' | 'frames' | 'cels';
  /** 单图或单帧尺寸；实际尺寸不符视为无效。待交付素材尺寸未知时省略。 */
  expectedSize?: { w: number; h: number };
  /** 单图中使用的区域（例如 alpha 包围盒） */
  imageCell?: CellRect;
  sheet?: { descriptorPath: AssetPath; format: 'fish-atlas' | 'penguin-rig'; key?: string; minCells: number };
  /** 帧序列：pattern 中的 %04d 替换为帧号 */
  frames?: { pattern: AssetPath; count: number; fps: number; start: number };
  /** 裁切帧序列（每帧附带 cels.tsv 坐标偏移） */
  cels?: CelSpec;
  /**
   * starter_pack：起步包已提供；supplement：起步包之外由用户另行交付、登记在 scripts/assets-supplement.json；
   * pending：尚未提供（含已获准但尚未 runtime 导入并校验的动作序列）
   */
  delivery: 'starter_pack' | 'supplement' | 'pending';
  note: string;
}

export const ASSET_SOURCES: Readonly<Record<AssetSourceId, AssetSource>> = {
  'src.room.main': {
    id: 'src.room.main',
    path: 'public/assets/rooms/hearth-main.png',
    kind: 'image',
    expectedSize: { w: 1672, h: 941 },
    delivery: 'starter_pack',
    note: '主屋整张底图，遮挡层由它裁切',
  },
  'src.room.archive': {
    id: 'src.room.archive',
    path: 'public/assets/rooms/archive.png',
    kind: 'image',
    expectedSize: { w: 1672, h: 941 },
    delivery: 'starter_pack',
    note: '档案室底图，含左侧卷轴筐',
  },
  'src.room.archive_no_left_basket': {
    id: 'src.room.archive_no_left_basket',
    path: 'public/assets/rooms/archive-no-left-basket.png',
    kind: 'image',
    expectedSize: { w: 1672, h: 941 },
    delivery: 'starter_pack',
    note: '去左筐底图：仅在抽卷/阅读叠层显示时使用，三张档案室底图互斥',
  },
  'src.room.archive_no_chest': {
    id: 'src.room.archive_no_chest',
    path: 'public/assets/rooms/archive-no-chest.png',
    kind: 'image',
    expectedSize: { w: 1672, h: 941 },
    delivery: 'supplement',
    note: '去箱底图：仅在雕花宝箱开合/定格叠层显示时使用，与含箱/去左筐底图严格互斥',
  },
  'src.fish.fall_roll': {
    id: 'src.fish.fall_roll',
    path: 'public/assets/characters/small-fish/entrance/assets/fall-roll-v1.png',
    kind: 'sheet',
    expectedSize: { w: 1246, h: 1263 },
    sheet: {
      descriptorPath: 'public/assets/characters/small-fish/entrance/atlas.json',
      format: 'fish-atlas',
      key: 'fall-roll-v1.png',
      minCells: 16,
    },
    delivery: 'starter_pack',
    note: '倒栽葱滑入 16 帧',
  },
  'src.fish.tap_peace': {
    id: 'src.fish.tap_peace',
    path: 'public/assets/characters/small-fish/entrance/assets/tap-peace-v1.png',
    kind: 'sheet',
    expectedSize: { w: 1774, h: 887 },
    sheet: {
      descriptorPath: 'public/assets/characters/small-fish/entrance/atlas.json',
      format: 'fish-atlas',
      key: 'tap-peace-v1.png',
      minCells: 8,
    },
    delivery: 'starter_pack',
    note: '#0 站立、#1 举手、#2 挥手、#3 手触锅、#4 挥手、#5 欢呼、#6 比耶、#7 闭眼比耶',
  },
  'src.fish.rest_seated': {
    id: 'src.fish.rest_seated',
    path: 'public/assets/characters/small-fish/rest/rest-girl-seated.png',
    kind: 'image',
    expectedSize: { w: 1173, h: 1341 },
    // alpha > 16 的包围盒；背景 alpha 为 0
    imageCell: { x: 26, y: 94, w: 1069, h: 1190 },
    delivery: 'supplement',
    note: '旧版透明打盹坐姿（闭眼、双手放在膝上、鱼尾在左侧），待机打盹使用',
  },
  'src.fish.idle_popsicle': {
    id: 'src.fish.idle_popsicle',
    path: 'public/assets/characters/small-fish/idle-popsicle.png',
    kind: 'image',
    delivery: 'pending',
    note: '舔草莓冰棍待机：无素材，预留挂载位',
  },
  'src.penguin.rig': {
    id: 'src.penguin.rig',
    path: 'public/assets/characters/penguin/chair-sleep/assets/penguin-left-seat-rig-v2.png',
    kind: 'sheet',
    expectedSize: { w: 1254, h: 1254 },
    sheet: {
      descriptorPath: 'public/assets/characters/penguin/chair-sleep/penguin-rig.json',
      format: 'penguin-rig',
      minCells: 4,
    },
    delivery: 'starter_pack',
    note: '#0 身体与披风、#1 南瓜帽头部（闭眼）、#2 完整睡姿合成、#3 大葱',
  },
  'src.fox.sleep': {
    id: 'src.fox.sleep',
    path: 'public/assets/characters/z-fox/sleep-v2.png',
    kind: 'image',
    expectedSize: { w: 1774, h: 887 },
    // 图中只有一个造型，以 alpha 包围盒作为 cell（待确认问题 2）
    imageCell: { x: 164, y: 6, w: 1393, h: 867 },
    delivery: 'starter_pack',
    note: '蜷缩睡姿，图中没有木牌（木牌是 HTML 控件）',
  },
  'src.dragon.sleep': {
    id: 'src.dragon.sleep',
    path: 'public/assets/characters/dragon/sleep-v3.png',
    kind: 'image',
    expectedSize: { w: 1454, h: 1082 },
    imageCell: { x: 412, y: 340, w: 951, h: 435 },
    delivery: 'starter_pack',
    note: '现行睡姿，按睡窝锚点放置',
  },
  'src.dragon.wake': {
    id: 'src.dragon.wake',
    path: 'public/assets/characters/dragon/wake/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 1116, h: 830 },
    frames: { pattern: 'public/assets/characters/dragon/wake/frames/frame_%04d.png', count: 97, fps: 24, start: 0 },
    delivery: 'supplement',
    note: '醒来伸爪 97 帧：已交付并校准睡窝映射锚点',
  },
  'src.dragon.pull': {
    id: 'src.dragon.pull',
    path: 'public/assets/characters/dragon/pull/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 650, h: 358 },
    frames: { pattern: 'public/assets/characters/dragon/pull/frames/frame_%04d.png', count: 97, fps: 24, start: 0 },
    delivery: 'supplement',
    note: '抽卷轴 97 帧：贴在房间坐标 (530,352)',
  },
  'src.dragon.read': {
    id: 'src.dragon.read',
    path: 'public/assets/characters/dragon/read/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 650, h: 358 },
    frames: { pattern: 'public/assets/characters/dragon/read/frames/frame_%04d.png', count: 141, fps: 24, start: 0 },
    delivery: 'supplement',
    note: '展开看一眼再合上 141 帧：贴在房间坐标 (530,352)',
  },
  'src.dragon.chest_open_end': {
    id: 'src.dragon.chest_open_end',
    path: 'public/assets/characters/dragon/chest/open-end.png',
    kind: 'image',
    expectedSize: { w: 1280, h: 720 },
    delivery: 'supplement',
    note: '雕花宝箱开箱末帧（第 120 帧 RGBA，供开箱定格静候阅读与减少动态静态回退）',
  },
  'src.dragon.chest_close_end': {
    id: 'src.dragon.chest_close_end',
    path: 'public/assets/characters/dragon/chest/close-end.png',
    kind: 'image',
    expectedSize: { w: 1280, h: 720 },
    delivery: 'supplement',
    note: '雕花宝箱关箱末帧（第 120 帧 RGBA，合盖后保持尾尖搭盖与减少动态静态回退）',
  },
  'src.imp.doze': {
    id: 'src.imp.doze',
    path: 'public/assets/characters/imp/idle/000.png',
    kind: 'cels',
    cels: {
      dir: 'public/assets/characters/imp/idle',
      tsvPath: 'public/assets/characters/imp/idle/cels.tsv',
      count: 6,
      fps: 5,
      origin: { x: 290, y: 103 },
      canvas: { w: 145, h: 138 },
    },
    delivery: 'supplement',
    note: '契约小恶魔待机：6 帧透明序列（cels.tsv 对齐）',
  },
  'src.imp.license_risk': {
    id: 'src.imp.license_risk',
    path: 'public/assets/characters/imp/left/000.png',
    kind: 'cels',
    cels: {
      dir: 'public/assets/characters/imp/left',
      tsvPath: 'public/assets/characters/imp/left/cels.tsv',
      count: 97,
      fps: 24,
      origin: { x: 58, y: 21 },
      canvas: { w: 422, h: 244 },
    },
    delivery: 'supplement',
    note: '契约小恶魔授权风险：left 97 帧透明序列',
  },
  'src.imp.no_conflict': {
    id: 'src.imp.no_conflict',
    path: 'public/assets/characters/imp/right/000.png',
    kind: 'cels',
    cels: {
      dir: 'public/assets/characters/imp/right',
      tsvPath: 'public/assets/characters/imp/right/cels.tsv',
      count: 97,
      fps: 24,
      origin: { x: 44, y: 54 },
      canvas: { w: 422, h: 198 },
    },
    delivery: 'supplement',
    note: '契约小恶魔无冲突：right 97 帧透明序列',
  },
  'src.imp.undetermined': {
    id: 'src.imp.undetermined',
    path: 'public/assets/characters/imp/left/000.png',
    kind: 'cels',
    cels: {
      dir: 'public/assets/characters/imp/left',
      tsvPath: 'public/assets/characters/imp/left/cels.tsv',
      count: 97,
      fps: 18,
      origin: { x: 58, y: 21 },
      canvas: { w: 422, h: 244 },
    },
    delivery: 'supplement',
    note: '契约小恶魔授权未定：left 97 帧透明序列（18fps）',
  },
  'src.grok.sleep': {
    id: 'src.grok.sleep',
    path: 'public/assets/characters/grok/sleep-clean.png',
    kind: 'image',
    expectedSize: { w: 543, h: 715 },
    imageCell: { x: 0, y: 0, w: 530, h: 715 },
    delivery: 'supplement',
    note: 'Grok 坐垫打盹静态立绘（裁去右侧 13px 杂边）',
  },
  'src.claude.reading': {
    id: 'src.claude.reading',
    path: 'public/assets/characters/claude/reading/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 448, h: 448 },
    frames: { pattern: 'public/assets/characters/claude/reading/frames/frame_%04d.png', count: 49, fps: 12, start: 0 },
    delivery: 'supplement',
    note: 'Claude 大小姐读书待机（sidepanel-fixed 白底抠透明 49 帧 @12fps）',
  },
  'src.claude.think': {
    id: 'src.claude.think',
    path: 'public/assets/characters/claude/think/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 448, h: 448 },
    frames: { pattern: 'public/assets/characters/claude/think/frames/frame_%04d.png', count: 49, fps: 12, start: 0 },
    delivery: 'supplement',
    note: 'Claude 大小姐持稿思考（01-report-think 白底抠透明 49 帧 @12fps）',
  },
  'src.claude.lower_book': {
    id: 'src.claude.lower_book',
    path: 'public/assets/characters/claude/lower-book/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 448, h: 448 },
    frames: { pattern: 'public/assets/characters/claude/lower-book/frames/frame_%04d.png', count: 49, fps: 12, start: 0 },
    delivery: 'supplement',
    note: 'Claude 大小姐合书放回腿上（02-lower-book 白底抠透明 49 帧 @12fps）',
  },
  'src.claude.opinion': {
    id: 'src.claude.opinion',
    path: 'public/assets/characters/claude/opinion/frames/frame_0000.png',
    kind: 'frames',
    expectedSize: { w: 448, h: 448 },
    frames: { pattern: 'public/assets/characters/claude/opinion/frames/frame_%04d.png', count: 49, fps: 12, start: 0 },
    delivery: 'supplement',
    note: 'Claude 大小姐举手发言（03-offer-opinion 白底抠透明 49 帧 @12fps）',
  },
};

/** 登记路径 → 运行时 URL（去掉 public 前缀）。 */
export function runtimeUrl(path: string): string {
  return path.startsWith('public/') ? `/${path.slice('public/'.length)}` : path;
}

export function frameUrls(source: AssetSource): string[] {
  if (source.cels) {
    const { dir, count } = source.cels;
    return Array.from({ length: count }, (_, i) => runtimeUrl(`${dir}/${String(i).padStart(3, '0')}.png`));
  }
  if (!source.frames) return [];
  const { pattern, count, start } = source.frames;
  return Array.from({ length: count }, (_, i) => runtimeUrl(pattern.replace('%04d', String(start + i).padStart(4, '0'))));
}
