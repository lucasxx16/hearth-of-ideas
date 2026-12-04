// 房间坐标（1672×941，原点为底图左上角，单位为底图像素）。
// 下列数值均为目测近似，标注"待校准"；开发模式加 ?calibrate=1 可叠加热点、锚点与遮挡多边形逐项核对。

import type { RoomPointId } from '../engine/characters/states';

export const ROOM_W = 1672;
export const ROOM_H = 941;

export interface RoomPoint {
  x: number;
  y: number;
}
export interface RoomBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type RoomPolygon = readonly RoomPoint[];

/** 精灵在房间中的放置：cell 内参考脚点对齐到房间锚点，按 scale 缩放（同一绑定的各帧共用左上角原点）。 */
export interface SpritePlacement {
  anchor: RoomPoint;
  /** 房间像素 / 图集像素 */
  scale: number;
  /** cell 内的参考脚点（图集像素） */
  foot: RoomPoint;
  /** 名义 cell 尺寸（图集像素），用于占位框 */
  cell: { w: number; h: number };
}

export function placementBox(p: SpritePlacement): RoomBox {
  return {
    x: p.anchor.x - p.foot.x * p.scale,
    y: p.anchor.y - p.foot.y * p.scale,
    w: p.cell.w * p.scale,
    h: p.cell.h * p.scale,
  };
}

function scaleFor(figureHeightPx: number, targetRoomHeight: number): number {
  return targetRoomHeight / figureHeightPx;
}

// ---------------------------------------------------------------- 主客厅
export const MAIN = {
  window: { x: 170, y: 90, w: 270, h: 310 },
  desk: { x: 120, y: 340, w: 380, h: 360 },
  chair: { x: 410, y: 440, w: 180, h: 225 },
  fireplace: { x: 735, y: 190, w: 395, h: 280 },
  firebox: { x: 820, y: 290, w: 210, h: 170 },
  chimney: { x: 790, y: 0, w: 300, h: 190 },
  cauldron: { x: 1110, y: 300, w: 110, h: 170 },
  bookshelf: { x: 1240, y: 80, w: 432, h: 520 },
  rug: { x: 470, y: 590, w: 940, h: 240 },
  chimneyTop: { x: 940, y: 10 },
  fireCenter: { x: 925, y: 400 },
  /** 雨只画在窗玻璃内（待校准） */
  rainClip: [
    { x: 215, y: 395 },
    { x: 215, y: 200 },
    { x: 235, y: 150 },
    { x: 270, y: 118 },
    { x: 320, y: 103 },
    { x: 370, y: 118 },
    { x: 405, y: 150 },
    { x: 428, y: 200 },
    { x: 428, y: 395 },
  ] as RoomPolygon,
} as const;

/** 前景遮挡多边形：用同一张底图经 clip-path 重绘，不新增像素（design D6）。 */
export const OCCLUDERS = {
  /** 烟囱石墙 + 壁炉台 + 两侧立柱（留出炉膛开口），小肥鱼入场前半段在它后面 */
  fireplaceFrame: [
    { x: 790, y: 0 },
    { x: 1090, y: 0 },
    { x: 1090, y: 190 },
    { x: 1130, y: 190 },
    { x: 1130, y: 470 },
    { x: 1030, y: 470 },
    { x: 1030, y: 290 },
    { x: 820, y: 290 },
    { x: 820, y: 470 },
    { x: 735, y: 470 },
    { x: 735, y: 190 },
    { x: 790, y: 190 },
  ] as RoomPolygon,
  /** 红椅前部：企鹅下半身坐在椅中 */
  chairFront: [
    { x: 415, y: 575 },
    { x: 578, y: 575 },
    { x: 578, y: 665 },
    { x: 415, y: 665 },
  ] as RoomPolygon,
} as const;

export const ROOM_POINTS: Readonly<Record<RoomPointId, RoomPoint>> = {
  fish_hand: { x: 740, y: 545 },
  penguin_lap: { x: 490, y: 540 },
  bookshelf: { x: 1330, y: 300 },
  firebox: { x: 925, y: 400 },
};

// 小肥鱼：tap-peace cell 约 444×444，站姿 bounds [85,16,359,418]；fall-roll cell 约 312×316，末帧 bounds [12,0,240,304]
const FISH_HEIGHT = 230;
/** 待机位在壁炉左前方，把炉膛正前方留给断线时的小z狐（两者不重叠） */
export const FISH_IDLE_ANCHOR: RoomPoint = { x: 700, y: 660 };
export const FISH_TAP_PEACE: SpritePlacement = {
  anchor: FISH_IDLE_ANCHOR,
  scale: scaleFor(402, FISH_HEIGHT),
  foot: { x: 222, y: 418 },
  cell: { w: 444, h: 444 },
};
export const FISH_FALL_ROLL: SpritePlacement = {
  anchor: FISH_IDLE_ANCHOR,
  scale: scaleFor(304, FISH_HEIGHT),
  foot: { x: 126, y: 304 },
  cell: { w: 312, h: 316 },
};
/**
 * 打盹坐姿（rest-girl-seated，alpha 包围盒 x26–1094、y94–1283）：
 * 锅沿宽约 612、两眼间距约 165（站姿约 194 与 55），按头部大小与站姿对齐，scale ≈ 0.572 / 3.1；
 * 参考点取源图 (600,1270)：靴底与鱼尾之间的着地线、头部略偏左处，使头部与站姿待机几乎同一 x。待校准。
 * foot 与 cell 一样以 cell 左上角 (26,94) 为原点。
 */
export const FISH_REST_CELL_ORIGIN: RoomPoint = { x: 26, y: 94 };
export const FISH_REST_SEATED: SpritePlacement = {
  anchor: FISH_IDLE_ANCHOR,
  scale: 0.185,
  foot: { x: 600 - FISH_REST_CELL_ORIGIN.x, y: 1270 - FISH_REST_CELL_ORIGIN.y },
  cell: { w: 1069, h: 1190 },
};
/** 睡眠泡泡挂点：源图 (672,548)，鼻尖右下；换算为 cell 内坐标。待校准。 */
export const FISH_REST_BUBBLE_AT: RoomPoint = { x: 672 - FISH_REST_CELL_ORIGIN.x, y: 548 - FISH_REST_CELL_ORIGIN.y };

/** 入场路径（脚点，待校准）：烟囱内 → 炉膛 → 滚出炉前 → 待机位。前 45% 在壁炉遮挡层之后。 */
export const FISH_ENTRANCE_PATH: readonly RoomPoint[] = [
  { x: 925, y: 300 },
  { x: 925, y: 460 },
  { x: 880, y: 590 },
  FISH_IDLE_ANCHOR,
];
export const FISH_ENTRANCE_BEHIND_UNTIL = 0.45;

// 企鹅：rig cell 627×627；#2 完整睡姿 bounds [111,16,559,594]（未校准 rig 时整图使用 #2）
export const PENGUIN_SEAT: SpritePlacement = {
  anchor: { x: 495, y: 595 },
  scale: scaleFor(578, 190),
  foot: { x: 335, y: 594 },
  cell: { w: 627, h: 627 },
};
/** rig 头部相对身体的偏移未知；未校准前所有企鹅状态使用 #2 整图（design：Penguin_Agent） */
export const PENGUIN_RIG_CALIBRATED = false;

// 小z狐：cell = alpha 包围盒 1393×867
const FOX_SCALE = 300 / 1393;
export const FOX_ASIDE: SpritePlacement = {
  anchor: { x: 1085, y: 795 },
  scale: FOX_SCALE,
  foot: { x: 696, y: 867 },
  cell: { w: 1393, h: 867 },
};
/** 炉膛正前方，盖住炉口下沿；水平范围约 795–1095，避开小肥鱼（约 622–778）与小恶魔区域（1118 起） */
export const FOX_GUARD: SpritePlacement = {
  anchor: { x: 945, y: 588 },
  scale: FOX_SCALE,
  foot: { x: 696, y: 867 },
  cell: { w: 1393, h: 867 },
};

// Grok：紫色坐垫旁打盹（裁去右侧 13px 后 cell 530×715）
export const GROK_CUSHION: SpritePlacement = {
  anchor: { x: 415, y: 800 },
  scale: 0.30,
  foot: { x: 265, y: 650 },
  cell: { w: 530, h: 715 },
};

// Claude 大小姐：右侧书架前红金扶手椅（水平镜像面向壁炉，避开书架星光门上半区、小恶魔与小z狐）
export const CLAUDE_CHAIR: SpritePlacement = {
  anchor: { x: 1375, y: 765 },
  scale: 295 / 448,
  foot: { x: 224, y: 435 },
  cell: { w: 448, h: 448 },
};

/** 契约小恶魔可点击落位框：坩埚与右侧书架之间（避开 idle/offline 时的 Z-Fox 与 Claude 扶手椅） */
export const IMP_BOX: RoomBox = { x: 1118, y: 478, w: 136, h: 126 };

// 契约小恶魔：保持 cels.tsv 原始原点对齐（不重居中，确保状态切换落脚像素一致）
export const IMP_IDLE_PLACEMENT: SpritePlacement = {
  anchor: { x: 1185, y: 600 },
  scale: 0.90,
  foot: { x: 71, y: 136 },
  cell: { w: 145, h: 138 },
};
export const IMP_LEFT_PLACEMENT: SpritePlacement = {
  anchor: { x: 1185, y: 600 },
  scale: 0.90,
  foot: { x: 303, y: 218 },
  cell: { w: 422, h: 244 },
};
export const IMP_RIGHT_PLACEMENT: SpritePlacement = {
  anchor: { x: 1185, y: 600 },
  scale: 0.90,
  foot: { x: 92, y: 193 },
  cell: { w: 422, h: 198 },
};

/** 主屋右侧书架星光传送门中心 */
export const BOOKSHELF_PORTAL = { cx: 1390, cy: 345, r: 95 } as const;

// ---------------------------------------------------------------- 档案室
export const ARCHIVE = {
  corridor: { x: 0, y: 180, w: 330, h: 470 },
  skylightClip: [
    { x: 690, y: 0 },
    { x: 945, y: 0 },
    { x: 900, y: 150 },
    { x: 705, y: 165 },
  ] as RoomPolygon,
  lamps: [
    { x: 1180, y: 240, r: 70 },
    { x: 1022, y: 322, r: 42 },
    { x: 1290, y: 318, r: 42 },
    { x: 92, y: 300, r: 40 },
    { x: 382, y: 400, r: 30 },
  ],
  nest: { x: 720, y: 470, w: 800, h: 300 },
  leftBasket: { x: 556, y: 520, w: 140, h: 170 },
  rightBasket: { x: 1520, y: 480, w: 120, h: 150 },
  chest: { x: 1370, y: 630, w: 220, h: 150 },
  /** pull/read 叠层原点（README：贴在 1672×941 底图的 (530,352)） */
  scrollOverlay: { x: 530, y: 352, w: 650, h: 358 },
  /** 归卷放回左筐透明叠层（1280×720 等比缩放 0.75 贴于 (440,260)，像素级衔接 read 末帧 140 与 wake 第 46 帧） */
  scrollReturnOverlay: { x: 440, y: 260, w: 960, h: 540, scale: 0.75 },
  /** 床上左右翻滚透明叠层（按原片内视角缩放做动态等比补偿：左端 0.84 对齐 wake/归卷，右端 0.63 像素级对齐宝箱睡龙，全程保持同一体型） */
  rollOverlay: {
    sourceW: 1280,
    sourceH: 720,
    left: { x: 470, y: 148, scale: 0.84 },
    right: { x: 856, y: 256, scale: 0.63 },
  },
  /** 雕花宝箱开合透明叠层（1280×720 等比缩放 0.499 贴于 (966,433)，同时对齐闭箱箱脚/锁扣与右侧睡窝上的小肥龙） */
  chestOverlay: { x: 966, y: 433, w: 639, h: 359, scale: 0.499 },
} as const;

// 小肥龙：sleep-v3 alpha 包围盒 951×435，与 wake/frame_0000.png 无缝对齐
export const DRAGON_NEST: SpritePlacement = {
  anchor: { x: 879, y: 621 },
  scale: 375 / 951,
  foot: { x: 475, y: 435 },
  cell: { w: 951, h: 435 },
};
/** wake 序列的已校准睡窝映射（与 pull/frame_0000.png 在 (530,352) 像素级衔接） */
export const DRAGON_WAKE_NEST_MAPPING: { x: number; y: number; scale: number } = {
  x: 591,
  y: 298,
  scale: 0.5075,
};

// ---------------------------------------------------------------- 树根短廊转场的镜头视口（房间坐标，待校准）
/** 镜头视口：房间中被放大到整个舞台的矩形，高度按 1672:941 由宽度决定。 */
export interface CameraView {
  x: number;
  y: number;
  w: number;
}
/** 以 (cx, cy) 为中心、宽 w 的视口，夹在底图范围内（不露出底图外的空白）。 */
export function cameraAround(cx: number, cy: number, w: number): CameraView {
  const width = Math.min(ROOM_W, Math.max(1, w));
  const h = (width * ROOM_H) / ROOM_W;
  const x = Math.min(ROOM_W - width, Math.max(0, cx - width / 2));
  const y = Math.min(ROOM_H - h, Math.max(0, cy - h / 2));
  return { x, y, w: width };
}
export const CAMERA_FULL: CameraView = { x: 0, y: 0, w: ROOM_W };
export const ROOT_PASSAGE = {
  /** 主客厅：左上角档案入口处的特写（入口标签中心约 194,51） */
  mainEntrance: cameraAround(194, 51, 640),
  /** 档案室左侧树根走廊深处（灯笼渐远处约 165,420） */
  tunnelDeep: cameraAround(165, 420, 420),
  /** 走廊口与石阶 */
  tunnelMouth: cameraAround(230, 470, 780),
  /** 小肥龙睡窝前的近景（睡窝约 x 780–1500、y 460–760） */
  nestNear: cameraAround(1000, 600, 1240),
  /** 落点回弹：比整屋略近一点 */
  settle: cameraAround(900, 560, 1610),
  /** 落地浮尘：睡窝前沿左侧的地面（待校准） */
  landingDust: { x: 790, y: 760 } as RoomPoint,
} as const;

// ---------------------------------------------------------------- 热点
export const HOTSPOTS = {
  archiveEntrance: { x: 24, y: 24, w: 340, h: 54 },
  deskManuscript: { x: 300, y: 420, w: 150, h: 80 },
  bookshelf: { x: 1260, y: 120, w: 390, h: 440 },
  archiveReturn: ARCHIVE.corridor,
  leftBasket: ARCHIVE.leftBasket,
  rightBasket: ARCHIVE.rightBasket,
  chest: ARCHIVE.chest,
} as const;

/** 书架丝带位置（每个已收录卷轴一条，最多 8 条） */
export function shelfRibbonSlot(i: number): RoomPoint {
  const col = i % 4;
  const row = Math.floor(i / 4);
  return { x: 1290 + col * 88, y: 170 + row * 100 };
}

export function polygonToClipPath(poly: RoomPolygon, box: RoomBox = { x: 0, y: 0, w: ROOM_W, h: ROOM_H }): string {
  const pts = poly.map((p) => `${(((p.x - box.x) / box.w) * 100).toFixed(3)}% ${(((p.y - box.y) / box.h) * 100).toFixed(3)}%`);
  return `polygon(${pts.join(', ')})`;
}
