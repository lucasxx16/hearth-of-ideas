/* The original Hearth night remains the fallback when no eligible platform is known. */
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import type { Cam } from './rain-industrial';
import { disc, dot, hash, rect, type Ctx } from './pixel';

const SKY = ['#0d0a1c', '#110d24', '#16112c', '#1c1534', '#231a3e', '#2b2048', '#33264f'];

let skyCache: HTMLCanvasElement | null = null;

function skyCanvas(): HTMLCanvasElement {
  if (skyCache) return skyCache;
  const c = document.createElement('canvas');
  c.width = VIEW_W;
  c.height = VIEW_H;
  const g = c.getContext('2d') as Ctx;
  const band = VIEW_H / SKY.length;
  SKY.forEach((col, i) => {
    rect(g, 0, Math.floor(i * band), VIEW_W, Math.ceil(band) + 1, col);
    // 两色交界处做一行棋盘抖动，避免死板的色带
    if (i > 0) {
      const y = Math.floor(i * band);
      for (let x = (i % 2); x < VIEW_W; x += 2) dot(g, x, y - 1, col);
    }
  });
  skyCache = c;
  return c;
}

export function drawHearthSky(ctx: Ctx, cam: Cam, t: number, reduce: boolean): void {
  ctx.drawImage(skyCanvas(), 0, 0);
  // 星星：固定位置，缓慢闪烁
  for (let i = 0; i < 70; i += 1) {
    const sx = Math.floor(hash(i * 3 + 1) * VIEW_W);
    const sy = Math.floor(hash(i * 3 + 2) * VIEW_H * 0.62);
    const tw = reduce ? 0.8 : 0.45 + 0.55 * Math.abs(Math.sin(t * (0.6 + hash(i) * 1.4) + i));
    ctx.globalAlpha = tw;
    dot(ctx, (sx - Math.floor(cam.x * 0.02)) % VIEW_W, sy, hash(i * 5) > 0.7 ? '#cfd8ff' : '#fff2cc');
    if (hash(i * 7) > 0.92) {
      dot(ctx, (sx - Math.floor(cam.x * 0.02)) % VIEW_W + 1, sy, '#fff2cc');
      dot(ctx, (sx - Math.floor(cam.x * 0.02)) % VIEW_W, sy + 1, '#fff2cc');
    }
  }
  ctx.globalAlpha = 1;
  // 月亮与光晕（与主厅窗外的月亮呼应）
  const mx = 338;
  const my = 40 + Math.round((cam.y + 141) * -0.02);
  ctx.globalAlpha = 0.08;
  disc(ctx, mx, my, 30, '#d8d2ff');
  ctx.globalAlpha = 0.12;
  disc(ctx, mx, my, 21, '#e6e0ff');
  ctx.globalAlpha = 1;
  disc(ctx, mx, my, 13, '#f3edcf');
  disc(ctx, mx + 3, my - 2, 4, '#e2dab6');
  disc(ctx, mx - 5, my + 4, 2.5, '#e2dab6');
  dot(ctx, mx + 6, my + 6, '#e2dab6');
}

interface Layer {
  f: number;
  fy: number;
  base: number;
  cell: number;
  body: string;
  roof: string;
  lit: string;
  litAlpha: number;
  minH: number;
  maxH: number;
}

const LAYERS: Layer[] = [
  { f: 0.12, fy: 0.08, base: 150, cell: 26, body: '#181030', roof: '#1d1438', lit: '#e6a24e', litAlpha: 0.45, minH: 12, maxH: 40 },
  { f: 0.3, fy: 0.18, base: 182, cell: 34, body: '#1f1639', roof: '#271c45', lit: '#f0ae55', litAlpha: 0.65, minH: 18, maxH: 60 },
  { f: 0.55, fy: 0.32, base: 222, cell: 46, body: '#271c44', roof: '#33255a', lit: '#ffc066', litAlpha: 0.85, minH: 30, maxH: 86 },
];

export function drawHearthParallax(ctx: Ctx, cam: Cam, t: number, reduce: boolean): void {
  // 远山
  const hillBase = 132 + Math.round(-(cam.y + 150) * 0.05);
  ctx.fillStyle = '#140d27';
  for (let sx = 0; sx < VIEW_W; sx += 1) {
    const u = sx + cam.x * 0.06;
    const hy = hillBase - 16 * Math.sin(u * 0.012) - 9 * Math.sin(u * 0.031 + 1.3);
    ctx.fillRect(sx, Math.round(hy), 1, VIEW_H - Math.round(hy));
  }
  LAYERS.forEach((L, li) => {
    const base = L.base + Math.round(-(cam.y + 141) * L.fy);
    const offset = cam.x * L.f;
    const k0 = Math.floor(offset / L.cell) - 1;
    const k1 = Math.ceil((offset + VIEW_W) / L.cell) + 1;
    for (let k = k0; k <= k1; k += 1) {
      const r = hash(k * 13 + li * 101);
      const bw = Math.round(L.cell * (0.6 + 0.35 * hash(k * 17 + li)));
      const bh = Math.round(L.minH + (L.maxH - L.minH) * r);
      const sx = Math.round(k * L.cell - offset + (L.cell - bw) / 2);
      const top = base - bh;
      rect(ctx, sx, top, bw, VIEW_H - top, L.body);
      // 坡屋顶
      const roofH = Math.max(3, Math.round(bw * 0.28));
      for (let i = 0; i < roofH; i += 1) {
        const inset = Math.round(((roofH - i) / roofH) * (bw / 2 - 1));
        rect(ctx, sx + inset - 1, top - roofH + i, bw - inset * 2 + 2, 1, L.roof);
      }
      // 远处的烟囱
      if (hash(k * 29 + li) > 0.6) rect(ctx, sx + Math.round(bw * 0.7), top - roofH - 3, 2, roofH + 2, L.roof);
      // 亮着的窗
      const rows = Math.max(1, Math.floor(bh / 9));
      const cols = Math.max(1, Math.floor(bw / 7));
      for (let ry = 0; ry < rows; ry += 1) {
        for (let cx = 0; cx < cols; cx += 1) {
          const hv = hash(k * 31 + ry * 7 + cx * 3 + li * 57);
          if (hv < 0.55) continue;
          const flicker = !reduce && hv > 0.97 ? 0.6 + 0.4 * Math.sin(t * 2 + k) : 1;
          ctx.globalAlpha = L.litAlpha * flicker;
          rect(ctx, sx + 2 + cx * 7, top + 3 + ry * 9, li === 2 ? 2 : 1, li === 2 ? 3 : 2, L.lit);
        }
      }
      ctx.globalAlpha = 1;
    }
  });
}

