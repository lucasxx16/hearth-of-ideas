/* Original procedural scenery. Pure decoration: world, hitboxes and camera live in the engine. */
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { disc, dot, hash, rect, type Ctx } from './pixel';

export interface Cam { x: number; y: number }

function makeCanvas(w: number, h: number, paint: (c: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d') as Ctx);
  return canvas;
}

// Integer line strokes preserve the scene's pixel grid even on steep diagonals.
export function stroke(c: Ctx, x: number, y: number, xx: number, yy: number, color: string, weight = 1): void {
  const n = Math.ceil(Math.max(Math.abs(xx - x), Math.abs(yy - y)));
  for (let i = 0; i <= n; i++) {
    const f = n ? i / n : 0;
    rect(c, x + (xx - x) * f, y + (yy - y) * f, weight, weight, color);
  }
}

let sky: HTMLCanvasElement | undefined;
export function drawSky(c: Ctx): void {
  sky ??= makeCanvas(VIEW_W, VIEW_H, (g) => {
    const grad = g.createLinearGradient(0, 0, VIEW_W * .38, VIEW_H);
    grad.addColorStop(0, '#12202c');
    grad.addColorStop(.35, '#334a52');
    grad.addColorStop(.72, '#748d89');
    grad.addColorStop(1, '#344e52');
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const glow = g.createRadialGradient(279, 70, 5, 279, 70, 155);
    glow.addColorStop(0, '#9da99b83');
    glow.addColorStop(.35, '#8b9c8d33');
    glow.addColorStop(1, '#8ba29300');
    g.fillStyle = glow;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    for (let i = 0; i < 11500; i++) {
      const x = hash(i * 34 + 2) * VIEW_W;
      const y = hash(i * 34 + 9) * VIEW_H;
      const band = Math.sin((y + 6 * Math.sin(x / 57)) / 6.3) > .51;
      rect(g, x, y, band ? 3 + hash(i) * 8 : 1, 1, band ? '#cbccb217' : '#131d291a');
    }
  });
  c.drawImage(sky, 0, 0);
}

const WIDTH = 576;
const HEIGHT = 330;
const TOP_PAD = 54;
const plans = [
  { color: '#536f72', shade: '#486569', rim: '#75908b', factor: .08, y: .06, base: 164 },
  { color: '#334c53', shade: '#293e48', rim: '#506b6d', factor: .23, y: .14, base: 197 },
  { color: '#263b43', shade: '#1c313b', rim: '#3d575b', factor: .42, y: .24, base: 231 },
] as const;
const panels: HTMLCanvasElement[] = [];

function paintDistrict(g: Ctx, i: number): void {
  const p = plans[i]!;
  const ground = p.base + TOP_PAD;
  let last: { x: number; y: number } | undefined;
  for (let j = 0; j < 15; j++) {
    const seed = i * 487 + j * 101;
    const r = (k: number) => hash(seed + k);
    const x = j * 39 + Math.floor(r(1) * 11) - 9;
    const width = Math.floor(17 + r(2) * (i === 0 ? 22 : 32));
    const top = Math.floor(ground - 38 - r(3) * (65 + i * 13));
    const dark = p.shade;
    const rim = p.rim;
    if (r(6) > .35) {
      const mast = 17 + r(13) * 23;
      const hx = x + 3 + r(7) * (width - 7);
      rect(g, hx, top - mast, i + 1, mast + 4, dark);
      rect(g, hx - 4, top - mast + 1, 9, 2, p.color);
      rect(g, hx - 2, top - mast + 8, 5, 2, rim);
      if (r(14) > .75) dot(g, hx, top - mast - 1, i ? '#ae8959' : '#819391');
      if (last && i > 0 && r(8) > .43) {
        const mid = (last.x + hx) * .5;
        const sag = Math.max(last.y, top - mast) + 7 + r(9) * 13;
        stroke(g, last.x, last.y, mid, sag, dark);
        stroke(g, mid, sag, hx, top - mast, dark);
      }
      last = { x: hx, y: top - mast };
    }
    rect(g, x, top + 4, width, HEIGHT - top, p.color);
    rect(g, x + 3, top + 1, width - 8, 5, p.color);
    rect(g, x + width - 6, top + 6, 6, HEIGHT - top, dark);
    rect(g, x - 2, top + 5, width + 4, 2, rim);
    rect(g, x + 2, top + 8, 1, 41 + r(15) * 26, rim);
    // Staggered cladding, vents and concrete staining, not a grid of lit windows.
    for (let row = 0; row < 7; row++) {
      const y = top + 13 + row * 11;
      rect(g, x + 4, y, width - 9, 1, dark);
      for (let col = 0; col < 2; col++) {
        const xx = x + 6 + col * (width - 12) / 2;
        rect(g, xx, y + 2, 3 + r(row * 7 + col + 45) * 3, 3 + r(row * 9 + col + 63) * 4, dark);
        if (r(row * 3 + col + 114) > .93) rect(g, xx + 1, y + 3, 2, 1, i ? '#987c56' : '#738582');
      }
    }
    for (let k = 0; k < 24; k++) {
      rect(g, x + 3 + r(k * 3 + 170) * (width - 8), top + 12 + r(k * 3 + 171) * 120, 1, 1 + r(k * 3 + 172) * 5,
        k % 3 === 0 ? '#9bb0a02c' : '#0e202532');
    }
    if (i > 0 && r(10) > .42) {
      const yy = top + 30 + r(17) * 36;
      rect(g, x + width - 10, yy, 24, 4 + i, dark);
      rect(g, x + width + 12, yy + 3, 5 + i, 45, dark);
      rect(g, x + width - 10, yy, 23, 1, rim);
      rect(g, x + width + 12, yy + 4, 1, 44, rim);
    }
  }
  // Gantry silhouette with gaps; depth is unambiguous because its edge is dimmer than any ledge.
  if (i === 1) {
    rect(g, 125, ground - 72, 120, 3, p.shade);
    rect(g, 143, ground - 69, 4, 92, p.shade);
    rect(g, 225, ground - 69, 4, 92, p.shade);
    for (let x = 130; x < 232; x += 12) {
      stroke(g, x, ground - 69, x + 10, ground - 61, p.shade);
      stroke(g, x + 10, ground - 61, x + 12, ground - 69, p.shade);
    }
  }
}

function wrap(v: number, w: number): number { return ((v % w) + w) % w; }

export function drawParallax(c: Ctx, cam: Cam, time: number, reduce: boolean): void {
  plans.forEach((p, i) => {
    panels[i] ??= makeCanvas(WIDTH, HEIGHT, (ct) => paintDistrict(ct, i));
    const x = -wrap(Math.floor(cam.x * p.factor), WIDTH);
    const y = -TOP_PAD + Math.round(-(cam.y + 141) * p.y);
    c.drawImage(panels[i]!, x, y);
    c.drawImage(panels[i]!, x + WIDTH, y);
    if (y + HEIGHT < VIEW_H) rect(c, 0, y + HEIGHT, VIEW_W, VIEW_H - (y + HEIGHT), p.color);
    // A mist band goes behind the next layer, keeping all interactive edges on top.
    const yy = Math.min(231, p.base - 31 + y + TOP_PAD);
    const fog = c.createLinearGradient(0, yy - 18, 0, yy + 49);
    fog.addColorStop(0, '#7e9c9200');
    fog.addColorStop(.52, i === 2 ? '#8aa39822' : '#a4b6a24a');
    fog.addColorStop(1, '#809f9600');
    c.fillStyle = fog;
    c.fillRect(0, yy - 18, VIEW_W, 67);
  });
  // Wind carries low white pinpoints of spray through the buildings; no motion in calm mode.
  const t = reduce ? 0 : time;
  for (let j = 0; j < 25; j++) {
    const x = wrap(hash(j * 7) * (VIEW_W + 25) - t * (8 + hash(j * 16) * 10), VIEW_W + 25) - 12;
    const y = 83 + hash(j * 17) * (VIEW_H - 83);
    rect(c, x, y, 2 + hash(j * 4) * 7, 1, '#d3e1c82a');
  }
}
