// 屋顶场景（代码绘制的像素画）：雨夜天空、月亮、三层远景小镇、屋脊 / 烟囱 / 木板 / 塔楼、自家小屋。
// 配色取主厅的冷暖：靛紫夜色 + 窗口暖橙 + 壁炉金星。
import type { RooftopTheme } from '../../rooftop/scenery';
import { platformReady, type Platform } from '../../rooftop/physics';
import type { World } from '../../rooftop/route';
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { disc, dot, hash, rect, type Ctx } from './pixel';

import { stroke, type Cam } from './rain-industrial';
import { drawMeadowTerrain, drawMeadowTread } from './meadow-terrain';

export type { Cam } from './rain-industrial';

const ROOF = {
  ridge: { tile: '#7c3d30', hi: '#a2563d', dark: '#4f241c', cap: '#b8664a' },
  tower: { tile: '#3e3b62', hi: '#58548a', dark: '#26233f', cap: '#6d68a3' },
  home: { tile: '#4a3a70', hi: '#6c57a0', dark: '#2c2148', cap: '#8a74c4' },
};

const WALL = { plaster: '#3a2b3c', plasterHi: '#4a3848', timber: '#24171c', stone: '#4b4656', stoneHi: '#5e5869', stoneDark: '#34303c' };

function warmWindow(ctx: Ctx, x: number, y: number, w: number, h: number, t: number, seed: number, arched = false): void {
  ctx.globalAlpha = 0.18;
  rect(ctx, x - 2, y - 2, w + 4, h + 4, '#ffb347');
  ctx.globalAlpha = 1;
  rect(ctx, x - 1, y - 1, w + 2, h + 2, WALL.timber);
  const flick = 0.85 + 0.15 * Math.sin(t * 3.1 + seed);
  ctx.globalAlpha = flick;
  rect(ctx, x, y, w, h, '#ffc65f');
  rect(ctx, x, y + Math.floor(h / 2), w, Math.ceil(h / 2), '#f39a3e');
  ctx.globalAlpha = 1;
  if (w >= 4) rect(ctx, x + Math.floor(w / 2), y, 1, h, WALL.timber);
  if (h >= 5) rect(ctx, x, y + Math.floor(h / 2), w, 1, WALL.timber);
  if (arched) {
    dot(ctx, x, y, WALL.timber);
    dot(ctx, x + w - 1, y, WALL.timber);
  }
}

/** 屋脊在顶、瓦面向下变宽的坡屋顶 + 下方墙面（一直画到画面底部）。 */
function house(ctx: Ctx, p: Platform, sx: number, sy: number, t: number, style: keyof typeof ROOF): void {
  const R = ROOF[style];
  const roofH = style === 'tower' ? 12 : 16;
  const flare = style === 'tower' ? 3 : 7;
  for (let r = 0; r < roofH; r += 1) {
    const inset = Math.round((flare * (roofH - r)) / roofH);
    const x0 = sx - flare + inset;
    const w = p.w + (flare - inset) * 2;
    rect(ctx, x0, sy + r, w, 1, r % 4 === 3 ? R.dark : R.tile);
    if (r % 4 !== 3) {
      for (let x = x0 + ((r >> 2) % 2) * 2; x < x0 + w; x += 4) dot(ctx, x, sy + r, R.hi);
    }
  }
  // 屋脊盖瓦（就是能站的那一条）
  rect(ctx, sx - 1, sy, p.w + 2, 2, R.cap);
  rect(ctx, sx - 1, sy + 2, p.w + 2, 1, R.dark);
  // 墙
  const wallTop = sy + roofH;
  const wx = sx - flare + 2;
  const ww = p.w + flare * 2 - 4;
  if (style === 'tower') {
    rect(ctx, wx, wallTop, ww, VIEW_H - wallTop + 4, WALL.stone);
    for (let y = wallTop; y < VIEW_H; y += 4) {
      for (let x = wx + ((y >> 2) % 2) * 3; x < wx + ww; x += 6) rect(ctx, x, y, 5, 1, WALL.stoneHi);
      rect(ctx, wx, y + 3, ww, 1, WALL.stoneDark);
    }
    // 圆窗
    const cx = wx + Math.floor(ww / 2);
    disc(ctx, cx, wallTop + 12, 5, WALL.timber);
    ctx.globalAlpha = 0.9;
    disc(ctx, cx, wallTop + 12, 4, '#ffd27a');
    ctx.globalAlpha = 1;
    rect(ctx, cx, wallTop + 8, 1, 4, WALL.timber);
    rect(ctx, cx, wallTop + 12, 3, 1, WALL.timber);
  } else {
    rect(ctx, wx, wallTop, ww, VIEW_H - wallTop + 4, WALL.plaster);
    rect(ctx, wx, wallTop, ww, 1, WALL.timber);
    for (let x = wx; x < wx + ww; x += 12) rect(ctx, x, wallTop, 2, VIEW_H - wallTop, WALL.timber);
    rect(ctx, wx + ww - 2, wallTop, 2, VIEW_H - wallTop, WALL.timber);
    for (let y = wallTop + 14; y < VIEW_H; y += 22) rect(ctx, wx, y, ww, 1, WALL.timber);
    let i = 0;
    for (let x = wx + 4; x + 6 < wx + ww; x += 12) {
      if (hash(p.id * 11 + i) > 0.35) warmWindow(ctx, x + 1, wallTop + 4, 5, 6, t, p.id + i);
      i += 1;
    }
  }
}

function brickColumn(ctx: Ctx, sx: number, sy: number, w: number, h: number, stone: boolean): void {
  const base = stone ? '#7d7887' : '#7b3f2f';
  const hi = stone ? '#a8a2b3' : '#9b5139';
  const mortar = stone ? '#4c4757' : '#3e2018';
  rect(ctx, sx, sy, w, h, base);
  for (let y = 0; y < h; y += 3) {
    rect(ctx, sx, sy + y + 2, w, 1, mortar);
    for (let x = ((y / 3) % 2) * 3; x < w; x += 6) {
      dot(ctx, sx + x, sy + y, hi);
      rect(ctx, sx + x + 5, sy + y, 1, 2, mortar);
    }
  }
  rect(ctx, sx, sy, 1, h, hi);
  rect(ctx, sx + w - 1, sy, 1, h, mortar);
}

function chimney(ctx: Ctx, p: Platform, sx: number, sy: number, t: number, stone: boolean, standalone: boolean): void {
  // 单独的烟囱是从下面屋顶里伸上来的高烟囱，一直画到画面底；叠在屋脊上的只画露出屋脊的一截
  const colH = standalone ? Math.max(20, VIEW_H - sy) : 20;
  brickColumn(ctx, sx + 1, sy + 3, p.w - 2, colH, stone);
  if (standalone && hash(p.id * 5) > 0.5) {
    // 烟囱身上挂一盏小灯
    ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 2 + p.id);
    disc(ctx, sx + p.w / 2, sy + 16, 4, '#ffb347');
    ctx.globalAlpha = 1;
    rect(ctx, sx + Math.floor(p.w / 2) - 1, sy + 15, 2, 3, '#ffd27a');
  }
  // 帽石：就是能站的那一条
  rect(ctx, sx - 1, sy, p.w + 2, 3, stone ? '#b9b3c6' : '#8f8796');
  rect(ctx, sx - 1, sy, p.w + 2, 1, stone ? '#dcd6e8' : '#b0a8b8');
  rect(ctx, sx + 2, sy + 1, p.w - 4, 1, '#1a1320');
}

// A pale wet cap sits exactly on the collision surface; dull background structures never use it.
function industrialDeck(ctx: Ctx, p: Platform, x: number, y: number, tower: boolean): void {
  const w = p.w;
  const shade = '#243334';
  const face = tower ? '#566c61' : '#526463';
  const seam = '#344646';
  const h = tower ? 112 : 79;
  const a = ctx.globalAlpha;
  const seed = p.id * 181;
  rect(ctx, x + 3, y + 8, w - 6, h, face);
  rect(ctx, x + 4, y + 12, 2, h - 5, '#718374');
  rect(ctx, x + w - 10, y + 9, 7, h, shade);
  rect(ctx, x - 2, y + h + 2, w + 4, 5, seam);
  for (let k = 16; k < h; k += tower ? 24 : 20) {
    rect(ctx, x + 4, y + k, w - 8, 1, seam);
    rect(ctx, x + 6, y + k + 1, w - 15, 1, '#7c8d791f');
  }
  if (w >= 27) {
    const cx = x + Math.round(w * .53);
    // Riveted vent with a damp, inlaid lip.
    rect(ctx, cx - 9, y + 21, 15, 12, '#293d3f');
    rect(ctx, cx - 8, y + 22, 13, 1, '#889081');
    for (let k = 24; k < 32; k += 2) rect(ctx, cx - 6, y + k, 9, 1, '#607573');
    // Rusted downspout behind the ledge.
    rect(ctx, x + 8, y + 10, 3, h - 15, '#66584a');
    rect(ctx, x + 8, y + 10, 1, h - 15, '#8e7860');
    rect(ctx, x + 10, y + h - 8, 9, 3, '#66584a');
    rect(ctx, x + 7, y + h - 22, 5, 2, '#9b8e6d');
  }
  for (let k = 0; k < Math.min(60, w); k++) {
    const xx = x + 4 + hash(seed + k * 3) * (w - 9);
    const yy = y + 12 + hash(seed + k * 3 + 1) * (h - 15);
    rect(ctx, xx, yy, 1 + (k % 5 === 0 ? 2 : 0), 1 + hash(seed + k * 3 + 2) * 7,
      k % 3 ? '#192a2d31' : '#b18c582a');
  }
  // Rim, exposed tongue and rivets are in front of all support structure.
  rect(ctx, x, y, w, 3, '#a8aa8a');
  rect(ctx, x, y + 2, w, 2, '#788778');
  rect(ctx, x, y + 4, w, 4, '#435552');
  rect(ctx, x + 2, y + 8, w - 4, 2, '#27383a');
  for (let k = 0; k < w; k += 7) {
    const v = hash(seed + 200 + k);
    if (v > .55) rect(ctx, x + k, y, Math.min(w - k, 1 + Math.floor(v * 3)), 1, '#d2cfaa');
    if (k > 1 && k < w - 2) dot(ctx, x + k, y + 5, '#afb097');
    if (v < .28 && k > 0) {
      dot(ctx, x + k - 1, y + 1, '#8c9a67');
      rect(ctx, x + k, y + 2, 1, 3 + Math.floor(v * 14), '#667b4c');
    }
  }
  ctx.globalAlpha = a;
}

function plank(ctx: Ctx, p: Platform, x: number, y: number): void {
  const w = p.w;
  stroke(ctx, x + 2, y + 5, x + 11, y + 14, '#435657', 2);
  stroke(ctx, x + w - 12, y + 13, x + w - 3, y + 4, '#435657', 2);
  rect(ctx, x + 9, y + 14, w - 18, 2, '#394b50');
  rect(ctx, x, y, w, 1, '#c8ad7f');
  rect(ctx, x, y + 1, w, 4, '#74654e');
  rect(ctx, x, y + 5, w, 2, '#445557');
  for (let k = 3; k < w - 2; k += 6) {
    rect(ctx, x + k, y + 1, 1, 3, '#403f39');
    dot(ctx, x + k + 1, y + 2, '#ac9471');
  }
}

function industrialStack(ctx: Ctx, p: Platform, x: number, y: number, t: number): void {
  const w = p.w;
  const h = Math.max(24, VIEW_H - y);
  rect(ctx, x + 2, y + 4, w - 4, h, '#53655f');
  rect(ctx, x + 3, y + 4, 2, h, '#788c7f');
  rect(ctx, x + w - 5, y + 4, 3, h, '#35484b');
  for (let k = 13; k < h; k += 15) {
    rect(ctx, x + 1, y + k, w - 2, 2, '#35484b');
    rect(ctx, x + 2, y + k, w - 4, 1, '#879682');
    if (k % 3 === 1) rect(ctx, x + 3, y + k + 3, 2, 6, '#91755c');
  }
  rect(ctx, x, y, w, 2, '#b5b69b');
  rect(ctx, x, y + 2, w, 4, '#657a71');
  rect(ctx, x + 2, y + 2, w - 4, 1, '#2c3e42');
  if (hash(p.id * 5) > .56) {
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * (.16 + .05 * Math.sin(t * 1.8 + p.id));
    disc(ctx, x + w / 2, y + 20, 6, '#d7a267');
    ctx.globalAlpha = a;
    rect(ctx, x + w / 2 - 2, y + 19, 4, 2, '#d8ae74');
  }
}

/** Collision strip matches world x/width; the stalks sit below the illuminated warning points. */
function hazard(ctx: Ctx, p: Platform, x: number, y: number): void {
  const trap = p.trap;
  if (!trap) return;
  const start = x + trap.x;
  const dark = '#4b312d';
  const rim = '#d7734d';
  rect(ctx, start, y - 1, trap.width, 2, '#632e29');
  for (let i = 0; i < trap.width - 2; i += 4) {
    const px = start + i;
    for (let d = 0; d < 7; d++) {
      const w = 1 + Math.floor(d / 3);
      rect(ctx, px + 2 - Math.floor(w / 2), y - 8 + d, Math.min(w, trap.width - i), 1, d < 4 ? rim : dark);
    }
    dot(ctx, px + 2, y - 8, '#f3a86a');
  }
}

/** Eden ledges: violet floating stone, crystalline threads, a continuous walkable top. */
function edenLedge(ctx: Ctx, p: Platform, x: number, y: number): void {
  const w = p.w;
  const height = p.kind === 'plank' ? 16 : p.kind === 'tower' ? 53 : 38;
  for (let d = 3; d < height; d++) {
    const taper = Math.round(d / height * Math.min(w * .42, 13));
    const left = taper + 1 +(d % 7 === 0 ? 1 : 0);
    rect(ctx, x + left, y + d, w - left - taper * 1.2 - 1, 1, d < height * .35 ? '#453761' : d < height * .71 ? '#353052' : '#22223b');
  }
  for (let i = 4; i < w - 5; i += 4) {
    const hv = hash(p.id * 111 + i);
    rect(ctx, x + i, y + 3, 1 + Math.floor(hv * 2), 2 + Math.floor(hv * 7), hv > .6 ? '#8375a1' : '#594c74');
    if (w > 24 && i > 7 && i < w - 7 && hv > .61) {
      stroke(ctx, x + i, y + 9, x + i + 3, y + 14, '#79638e');
      dot(ctx, x + i + 2, y + 12, '#a78cc5');
    }
  }
  rect(ctx, x, y, w, 1, '#c9b5e9');
  rect(ctx, x, y + 1, w, 2, '#9182af');
  rect(ctx, x + 1, y + 3, w - 2, 1, '#61537c');
}

function homeHouse(ctx: Ctx, p: Platform, sx: number, sy: number, t: number): void {
  house(ctx, p, sx, sy, t, 'home');
  // 自家小屋：拱窗里透出壁炉暖光，墙上爬着藤
  const wallTop = sy + 16;
  const cx = sx + Math.floor(p.w / 2) - 7;
  rect(ctx, cx - 1, wallTop + 3, 16, 14, WALL.timber);
  ctx.globalAlpha = 0.25;
  rect(ctx, cx - 4, wallTop, 22, 20, '#ffb347');
  ctx.globalAlpha = 1;
  rect(ctx, cx, wallTop + 5, 14, 12, '#ffcf6a');
  rect(ctx, cx + 1, wallTop + 4, 12, 1, '#ffcf6a');
  rect(ctx, cx, wallTop + 11, 14, 6, '#f39a3e');
  rect(ctx, cx + 6, wallTop + 4, 2, 13, WALL.timber);
  rect(ctx, cx, wallTop + 10, 14, 1, WALL.timber);
  // 窗里的书架剪影
  for (let i = 0; i < 4; i += 1) rect(ctx, cx + 1 + i * 3 + (i > 1 ? 2 : 0), wallTop + 12, 2, 4, '#6b3a22');
  // 藤蔓
  for (let i = 0; i < 9; i += 1) {
    const vx = sx - 2 + ((i * 5) % Math.max(6, p.w)) ;
    dot(ctx, vx, wallTop + (i % 3), '#4f7a3a');
    dot(ctx, vx + 1, wallTop + 1 + (i % 3), '#6f9e4c');
  }
  void t;
}

/** 升起 / 下沉动画的偏移与透明度（"把前方接成回家路线"）。 */
export function drawPlatform(ctx: Ctx, p: Platform, cam: Cam, t: number, world: World, extraDy = 0, alpha = 1, reduce = false, theme: RooftopTheme = 'hearth-night'): void {
  if (!platformReady(p, t)) return;
  const sx = Math.round(p.x - cam.x);
  const sy = Math.round(p.y - cam.y) + (reduce ? 0 : extraDy);
  if (sx > VIEW_W + 40 || sx + p.w < -40) return;
  ctx.globalAlpha = alpha;
  if (theme === 'eden-orbit' && p.kind !== 'home_ridge' && p.kind !== 'home_chimney') {
    edenLedge(ctx, p, sx, sy);
    hazard(ctx, p, sx, sy);
    ctx.globalAlpha = 1;
    return;
  }
  if (theme === 'windmeadow' && p.kind !== 'home_ridge' && p.kind !== 'home_chimney') {
    drawMeadowTerrain(ctx, p, sx, sy, reduce ? 0 : t);
    if (extraDy !== 0 || alpha !== 1) hazard(ctx, p, sx, sy);
    ctx.globalAlpha = 1;
    return;
  }
  switch (p.kind) {
    case 'ridge':
      industrialDeck(ctx, p, sx, sy, false);
      break;
    case 'tower':
      industrialDeck(ctx, p, sx, sy, true);
      break;
    case 'home_ridge':
      homeHouse(ctx, p, sx, sy, reduce ? 0 : t);
      break;
    case 'plank':
      plank(ctx, p, sx, sy);
      break;
    case 'chimney':
      industrialStack(ctx, p, sx, sy, reduce ? 0 : t);
      break;
    case 'home_chimney': {
      // 叠在自家屋脊上的石砌烟囱；顶上有一点点金色火星
      const onRidge = world.platforms.some((q) => q.kind === 'home_ridge' && q.x <= p.x && q.x + q.w >= p.x + p.w) || world.homeBelow?.chimney.id === p.id;
      chimney(ctx, p, sx, sy, t, true, !onRidge);
      if (!reduce && Math.floor(t * 2) % 3 === 0) dot(ctx, sx + Math.floor(p.w / 2), sy - 3 - Math.floor((t * 20) % 6), '#ffd27a');
      break;
    }
  }
  hazard(ctx, p, sx, sy);
  ctx.globalAlpha = 1;
}

/** 平台按远近顺序画：先画所有房子（屋顶在下层），再画叠在屋脊上的烟囱口。 */
export function drawPlatforms(ctx: Ctx, world: World, cam: Cam, t: number, reduce = false, theme: RooftopTheme = 'hearth-night'): void {
  const list = [...world.platforms];
  if (world.homeBelow) list.push(world.homeBelow.ridge, world.homeBelow.chimney);
  const order = (p: Platform) => {
    if (p.kind === 'home_chimney') return 3;
    // Keep the visible house in front of the first cliff's outer bank.
    if (p.kind === 'home_ridge' && theme === 'windmeadow') return 2;
    return p.kind === 'plank' ? 1 : 0;
  };
  list.sort((a, b) => order(a) - order(b) || (theme === 'windmeadow' ? a.y - b.y : b.y - a.y));
  // 被撤掉的旧路线下沉淡出；被 🗿 砸碎的平台碎成几块往下掉
  for (const g of world.ghosts) {
    const k = (t - g.removedAt) / (g.broken ? 1.1 : 0.5);
    if (k >= 1 || k < 0) continue;
    if (!g.broken) {
      drawPlatform(ctx, { ...g.p, bornAt: 0 }, cam, t, world, Math.round(k * k * 60), 1 - k, reduce, theme);
      continue;
    }
    const sx = Math.round(g.p.x - cam.x);
    const sy = Math.round(g.p.y - cam.y);
    const pieces = Math.max(3, Math.round(g.p.w / 7));
    const dt = t - g.removedAt;
    // 脚下一空：整栋房子往下塌，屋脊碎成几块
    drawPlatform(ctx, { ...g.p, bornAt: 0 }, cam, t, world, Math.round(30 * dt + 260 * dt * dt), 1 - k * k, reduce, theme);
    for (let i = 0; i < pieces; i += 1) {
      const px = sx + (i * g.p.w) / pieces + (hash(i + g.p.id) - 0.5) * 18 * dt;
      const py = sy + 120 * dt * dt * (0.8 + hash(i * 3 + g.p.id) * 0.6) + 10 * dt;
      ctx.globalAlpha = 1 - k;
      rect(ctx, px, py, Math.ceil(g.p.w / pieces) - 1, 3, theme === 'windmeadow' ? '#637e54' : theme === 'eden-orbit' ? '#766591' : g.p.kind === 'plank' ? '#74654e' : '#697c70');
      rect(ctx, px, py + 3, Math.ceil(g.p.w / pieces) - 1, 1, '#3e2018');
    }
    ctx.globalAlpha = 1;
  }
  for (const p of list) drawPlatform(ctx, p, cam, t, world, 0, 1, reduce, theme);
  // Long cliff faces and hanging roots are scenery, never a layer that can
  // hide a solid landing. Paint the small walkable lips above that scenery.
  if (theme === 'windmeadow') {
    for (const p of list) {
      if (p.kind === 'home_ridge' || p.kind === 'home_chimney' || !platformReady(p, t)) continue;
      const x = Math.round(p.x - cam.x);
      const y = Math.round(p.y - cam.y);
      if (x >= VIEW_W || x + p.w <= 0 || y < -6 || y >= VIEW_H) continue;
      drawMeadowTread(ctx, p, x, y);
      hazard(ctx, p, x, y);
    }
  }
}

export function drawRain(ctx: Ctx, t: number): void {
  ctx.save();
  for (let i = 0; i < 89; i += 1) {
    const near = i % 4 === 0;
    const speed = (near ? 250 : 138) + hash(i * 9) * 70;
    const drift = near ? .29 : .22;
    const sx = hash(i * 4 + 1) * (VIEW_W + 44);
    const sy = hash(i * 4 + 2) * (VIEW_H + 22);
    const yy = ((sy + t * speed) % (VIEW_H + 22)) - 12;
    const raw = sx - (t * speed * drift) % (VIEW_W + 44);
    const xx = ((raw % (VIEW_W + 44)) + VIEW_W + 44) % (VIEW_W + 44) - 22;
    ctx.globalAlpha = near ? .22 : .14;
    stroke(ctx, xx, yy, xx - (near ? 3 : 1), yy + (near ? 11 : 5), '#bfcfc3');
  }
  ctx.restore();
}

export function drawVignette(ctx: Ctx): void {
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H * 0.55, VIEW_H * 0.35, VIEW_W / 2, VIEW_H * 0.55, VIEW_W * 0.7);
  g.addColorStop(0, 'rgba(12,21,27,0)');
  g.addColorStop(1, 'rgba(12,21,27,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
