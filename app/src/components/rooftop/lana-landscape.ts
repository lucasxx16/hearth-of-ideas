/* Original pixel scenery. Background only: no collision, input, or route dependencies. */
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { dot, hash, rect, type Ctx } from './pixel';
import { stroke, type Cam } from './rain-industrial';

const TILE = 720;
const PAD = 68;
const HEIGHT = 336;
const TAU = Math.PI * 2;
const wrap = (value: number, modulus: number) => ((value % modulus) + modulus) % modulus;

function layer(w: number, h: number, paint: (g: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (context) paint(context);
  return canvas;
}

function shape(g: Ctx, points: ReadonlyArray<readonly [number, number]>, color: string): void {
  g.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(Math.round(x), Math.round(y));
    else g.lineTo(Math.round(x), Math.round(y));
  });
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

let sky: HTMLCanvasElement | undefined;
export function drawLanaSky(c: Ctx): void {
  sky ??= layer(VIEW_W, VIEW_H, (g) => {
    const colors = g.createLinearGradient(0, 4, 0, VIEW_H);
    colors.addColorStop(0, '#337f9c');
    colors.addColorStop(.4, '#6caebe');
    colors.addColorStop(.77, '#b5d6c0');
    colors.addColorStop(1, '#e1e1b1');
    g.fillStyle = colors;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    // Airy, nearly lost in the sky: no hard graphic horizon.
    const glow = g.createRadialGradient(299, 188, 75, 299, 188, 158);
    glow.addColorStop(0, '#b9e1d800');
    glow.addColorStop(.86, '#b9e1d812');
    glow.addColorStop(.96, '#c3efe83b');
    glow.addColorStop(1, '#d8efe359');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(299, 188, 158, 0, TAU);
    g.fill();
    g.save();
    g.translate(294, 151);
    g.rotate(-.29);
    g.strokeStyle = '#e0f1d832';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(0, 0, 197, 28, 0, 3.57, 6.02);
    g.stroke();
    g.restore();
    for (let i = 0; i < 5300; i++) {
      const x = hash(19 * i + 7) * VIEW_W, y = hash(19 * i + 11) * VIEW_H;
      dot(g, x, y, i % 3 ? '#e6f3d319' : '#3168871b');
    }
  });
  c.drawImage(sky, 0, 0);
}

// A scan-line oval avoids expensive per-pixel paths when baking the cloud atlas.
function oval(g: Ctx, x: number, y: number, rx: number, ry: number, color: string): void {
  for (let dy = -Math.floor(ry); dy <= ry; dy++) {
    const half = Math.max(.5, rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)));
    rect(g, x - half, y + dy, half * 2, 1, color);
  }
}

let clouds: HTMLCanvasElement | undefined;
function cloudAtlas(g: Ctx): void {
  const groups = [[60, 116, 88, 41], [235, 102, 58, 26], [399, 104, 94, 55],
    [549, 119, 55, 24], [666, 111, 65, 33]];
  groups.forEach(([cx, cy, width, height], k) => {
    for (const dx of [-TILE, 0, TILE]) {
      const x = cx! + dx, y = cy!, w = width!, h = height!;
      for (let p = 0; p < 15; p++) {
        const seed = k * 891 + p * 71;
        const spread = (p / 14 - .5) * w;
        const rise = (1 - Math.abs(spread / (w * .63))) * h * (.35 + hash(seed) * .65);
        const rx = 7 + hash(seed + 1) * w * .18, ry = 4 + hash(seed + 3) * h * .3;
        oval(g, x + spread, y - rise + 9, rx, ry, '#a2c4bb');
        oval(g, x + spread - 3, y - rise + 3, rx * .9, ry * .9, '#d8debc');
        oval(g, x + spread - 5, y - rise, rx * .82, ry * .76, '#f1e9c8');
      }
      for (let p = 0; p < 120; p++) {
        const seed = k * 311 + p * 9;
        const xx = x + (hash(seed + 1) - .5) * w * 1.2;
        const yy = y - 2 + (hash(seed + 2) - .6) * h;
        rect(g, xx, yy, 1 + hash(seed + 4) * 5, 1, p % 4 ? '#e8e9c62c' : '#f6efd56b');
      }
    }
  });
}

const plans = [
  { parallax: .12, vertical: .09, base: 138, scale: 19, color: '#7ea9a3', shade: '#6f9e9d', light: '#a5c2a6' },
  { parallax: .28, vertical: .16, base: 171, scale: 27, color: '#58968a', shade: '#477f7a', light: '#7ca998' },
  { parallax: .48, vertical: .24, base: 210, scale: 26, color: '#527e6c', shade: '#395f58', light: '#739778' },
  { parallax: .67, vertical: .28, base: 225, scale: 14, color: '#73925c', shade: '#405c4d', light: '#a9b879' },
] as const;
const groundAtlases: HTMLCanvasElement[] = [];

function paintGround(g: Ctx, i: number): void {
  const p = plans[i]!;
  const crest = (x: number) => {
    const a = x / TILE * TAU;
    return PAD + p.base - p.scale * (.48 * Math.sin(a * 2 + i * 1.8) +
      .26 * Math.sin(a * 5 + i * 2.17) + .13 * Math.sin(a * 9 + i * 3.45));
  };
  const polygon: [number, number][] = [[0, HEIGHT], [0, crest(0)]];
  for (let x = 2; x <= TILE; x += 2) polygon.push([x, crest(x)]);
  polygon.push([TILE, HEIGHT]);
  shape(g, polygon, p.color);
  // Lower, softer facets have fewer high-contrast marks than collision ledges.
  for (let j = 0; j < 64; j++) {
    const id = i * 4871 + j * 83;
    const x = j / 64 * TILE + (hash(id) - .5) * 34;
    const high = 2 + hash(id + 1) * (i === 3 ? 4 : 13);
    const wide = (i === 3 ? 4 : 7) + hash(id + 2) * (i === 3 ? 6 : 17);
    for (const dx of [-TILE, 0, TILE]) {
      const xx = x + dx;
      const y = crest(x) + (i === 3 ? 2 : 4);
      if (i === 3) {
        stroke(g, xx, y + 3, xx + 2 + high / 2, y - high, p.light);
      } else {
        const tuft = hash(id + 5);
        const tip = xx - wide * (.36 - tuft * .55);
        oval(g, xx, y + 5, wide, 5 + high * .27, p.shade);
        oval(g, xx - wide * .38, y - high * .22, wide * .64, 3 + high * .35, p.shade);
        oval(g, tip, y - high * .51, wide * .48, 3 + high * .45, p.shade);
        oval(g, xx + wide * .51, y + 2 - high * .34, wide * .37, 4 + high * .34, p.shade);
        oval(g, tip - 2.5, y - high * .68, wide * .34, 1 + high * .31, p.light);
        if (tuft > .47) oval(g, xx - wide * .46, y - high * .21, wide * .27, 1 + high * .19, p.light);
      }
    }
  }
  for (let j = 0; j < 3300; j++) {
    const seed = i * 7931 + j * 21;
    const x = hash(seed + 1) * TILE;
    const y = crest(x) + 2 + hash(seed + 3) * (i === 3 ? 48 : 68);
    rect(g, x, y, 1 + hash(seed + 4) * (i === 3 ? 3 : 5), 1,
      j % 3 ? '#c8dba02d' : '#243f5028');
  }
}

function tile(c: Ctx, atlas: HTMLCanvasElement, shift: number, y: number): void {
  const left = -wrap(Math.floor(shift), TILE);
  c.drawImage(atlas, left, y);
  c.drawImage(atlas, left + TILE, y);
}

export function drawLanaParallax(c: Ctx, cam: Cam, time: number, reduce: boolean): void {
  const drift = reduce ? 0 : time;
  clouds ??= layer(TILE, 145, cloudAtlas);
  tile(c, clouds, cam.x * .045 - drift * 1.4, Math.round(-(cam.y + 141) * .035));
  plans.forEach((p, i) => {
    groundAtlases[i] ??= layer(TILE, HEIGHT, (g) => paintGround(g, i));
    const y = -PAD + Math.round(-(cam.y + 141) * p.vertical);
    tile(c, groundAtlases[i]!, cam.x * p.parallax, y);
    if (y + HEIGHT < VIEW_H) rect(c, 0, y + HEIGHT, VIEW_W, VIEW_H - y - HEIGHT, p.color);
    if (i < 2) {
      gossamer(c, p.base + y + PAD, i);
    }
  });
  for (let i = 0; i < 12; i++) {
    const x = wrap(hash(i * 17 + 2) * (VIEW_W + 20) + drift * (4 + hash(i) * 9), VIEW_W + 20) - 10;
    const y = 51 + hash(i * 17 + 4) * 161 + Math.sin(drift * .8 + i) * 2;
    rect(c, x, y, i % 4 ? 1 : 2, 1, '#f6f0cb70');
  }
}

function gossamer(c: Ctx, y: number, i: number): void {
  const fog = c.createLinearGradient(0, y - 15, 0, y + 39);
  fog.addColorStop(0, '#d4e6c300');
  fog.addColorStop(.53, i ? '#d4e6c340' : '#dce7ca62');
  fog.addColorStop(1, '#d4e6c300');
  c.fillStyle = fog;
  c.fillRect(0, y - 15, VIEW_W, 54);
}

