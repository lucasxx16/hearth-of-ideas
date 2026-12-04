/* Original procedural X scenery: the ringed violet archipelago. No gameplay hitboxes. */
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { dot, hash, rect, type Ctx } from './pixel';
import { stroke, type Cam } from './rain-industrial';

const TAU = 2 * Math.PI;
const wrap = (v: number, m: number): number => ((v % m) + m) % m;
type Point = readonly [number, number];

function poly(c: Ctx, points: readonly Point[], fill: string): void {
  c.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) c.moveTo(Math.round(x), Math.round(y));
    else c.lineTo(Math.round(x), Math.round(y));
  }
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

let sky: HTMLCanvasElement | undefined;
export function drawEdenSky(c: Ctx): void {
  if (!sky) {
    const sheet = document.createElement('canvas');
    sheet.width = VIEW_W;
    sheet.height = VIEW_H;
    const context = sheet.getContext('2d');
    if (!context) {
      rect(c, 0, 0, VIEW_W, VIEW_H, '#161836');
      return;
    }
    const g = context;
    const space = g.createLinearGradient(0, 0, 105, VIEW_H);
    space.addColorStop(0, '#10182c');
    space.addColorStop(.46, '#27284e');
    space.addColorStop(.83, '#434168');
    space.addColorStop(1, '#272e51');
    g.fillStyle = space;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const nebula = g.createRadialGradient(272, 114, 6, 272, 114, 161);
    nebula.addColorStop(0, '#514475aa');
    nebula.addColorStop(.55, '#71618750');
    nebula.addColorStop(1, '#71618700');
    g.fillStyle = nebula;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    for (let i = 0; i < 1720; i++) {
      const y = Math.floor(hash(15 * i + 140) * VIEW_H);
      dot(g, hash(13 * i + 53) * (VIEW_W - 1), y, i % 3 ? '#a79ecb11' : '#060a2217');
    }
    for (let i = 0; i < 100; ++i) {
      const x = hash(17 * i + 151) * (VIEW_W - 1);
      const y = hash(19 * i + 147) * (VIEW_H - 1);
      dot(g, x, y, i % 5 ? '#b8b3e942' : '#a3dfe397');
    }

    // The far half goes behind the disk; the near half crosses it.
    const px = VIEW_W * .68, py = VIEW_H * .38, radius = 62;
    function rings(start: number, end: number): void {
      for (const [r, h, opacity, weight] of [
        [115, 18, '#a793b46b', 1.4], [123, 22, '#bdabca97', 2.8],
        [128, 24, '#d8bece6d', 1.3], [137, 27, '#8d7ead55', 1.8],
        [143, 30, '#a8a2cb3c', 1],
      ] as const) {
        g.strokeStyle = opacity;
        g.lineWidth = weight;
        g.beginPath();
        g.ellipse(px, py, r, h, -.37, start, end);
        g.stroke();
      }
    }
    rings(Math.PI, TAU);
    g.save();
    g.beginPath();
    g.arc(px, py, radius, 0, TAU);
    g.clip();
    const globe = g.createLinearGradient(px - radius, py - radius, px + radius, py + radius);
    globe.addColorStop(0, '#aaa0ba');
    globe.addColorStop(.29, '#82729f');
    globe.addColorStop(.58, '#57517e');
    globe.addColorStop(1, '#282640');
    g.fillStyle = globe;
    g.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    for (let j = 0; j < 15; j++) {
      const y = py - 52 + j * 8 + hash(j + 21) * 4;
      poly(g, [[px - 64, y + 22], [px - 36, y + 7], [px + 12, y + 1],
        [px + 64, y - 19], [px + 64, y - 12], [px + 24, y + 6],
        [px - 34, y + 11], [px - 64, y + 26]], j % 3 ? '#c3a8c225' : '#27244037');
    }
    g.restore();
    g.beginPath();
    g.arc(px, py, radius - .6, 3.23, 5.42);
    g.lineWidth = 1.5;
    g.strokeStyle = '#f0bfd26b';
    g.stroke();
    rings(0, Math.PI);
    sky = sheet;
  }
  c.drawImage(sky, 0, 0);
}

const strata = [
  { x: .12, y: .14, sx: 118, sy: 79, scale: .55, cap: '#675e88', ledge: '#514d72', base: '#3e3b63', facet: '#4d476e', lamp: '#777aab' },
  { x: .26, y: .25, sx: 161, sy: 101, scale: .81, cap: '#6f5a8c', ledge: '#4e3c69', base: '#343050', facet: '#4a3b68', lamp: '#739cad' },
  { x: .48, y: .38, sx: 188, sy: 135, scale: 1.12, cap: '#654576', ledge: '#473359', base: '#272644', facet: '#3d3054', lamp: '#76b4c1' },
] as const;
type Stratum = typeof strata[number];

function island(c: Ctx, x: number, y: number, r: number, seed: number, p: Stratum, far: boolean): void {
  const d = r * (.73 + hash(seed + 5) * .37);
  poly(c, [[x - r, y - 2], [x - r * .65, y - 6], [x + r * .68, y - 5], [x + r, y + 2],
    [x + r * .91, y + d * .34], [x + r * .54, y + d * .34],
    [x + r * .48, y + d * .62], [x + r * .19, y + d * .62],
    [x + r * .11, y + d], [x - r * .17, y + d * .85],
    [x - r * .32, y + d * .50], [x - r * .66, y + d * .50],
    [x - r * .71, y + d * .22], [x - r, y + d * .22]], p.base);
  poly(c, [[x - r, y - 2], [x - r * .62, y - 9], [x - r * .18, y - 8],
    [x + r * .02, y - 11], [x + r * .68, y - 5], [x + r, y + 2],
    [x + r * .64, y + 5], [x + r * .22, y + 3], [x - r * .27, y + 7]], p.ledge);
  poly(c, [[x - r, y - 2], [x - r * .62, y - 9], [x - r * .18, y - 8],
    [x + r * .02, y - 11], [x + r * .68, y - 5], [x + r * .86, y - 1],
    [x + r * .19, y + 1], [x - r * .27, y + 4]], p.cap);
  poly(c, [[x - r * .20, y + 6], [x + r * .24, y + 4], [x + r * .19, y + d * .61],
    [x + r * .11, y + d], [x - r * .19, y + d * .84], [x - r * .31, y + d * .50]], p.facet);
  for (let i = 0; i < 7; i++) {
    const u = hash(seed + 37 * i + 79);
    const cx = x + (u - .5) * r * 1.46;
    const cy = y + 7 + hash(seed + 51 * i + 111) * d * (.46 - .40 * Math.abs(u - .5));
    rect(c, cx, cy, 2 + hash(seed + i + 48) * r * .16, i % 2 ? 1 : 2, i % 2 ? p.ledge : p.facet);
  }
  if (far) return;

  // Crystal clusters sit on the non-interactive silhouette, softly lit rather than hazard-bright.
  for (let i = 0; i < 4; i++) {
    const cx = x + (hash(seed + 31 * i + 1) - .5) * r * 1.42;
    const cy = y - 6 + i;
    const h = 6 + hash(seed + 37 * i + 5) * r * .33;
    const lean = (hash(seed + 29 * i + 8) - .5) * h * .64;
    poly(c, [[cx - 3, cy], [cx + lean - 1, cy - h + 2], [cx + lean + 2, cy - h],
      [cx + lean + 4, cy - h * .66], [cx + 4, cy + 1]], p.lamp);
    stroke(c, cx + lean + 1, cy - h + 1, cx + 2, cy, '#30274e9c');
  }
  // A bioluminescent pendant vine and a couple tiny saprophyte caps.
  if (hash(seed + 88) > .35) {
    const vx = x - r * .57, vy = y + d * .47;
    const len = Math.round(d * .64);
    stroke(c, vx, vy, vx + 3, vy + len * .53, '#64598098');
    stroke(c, vx + 3, vy + len * .53, vx + 1, vy + len, '#64598098');
    dot(c, vx + 1, vy + len, p.lamp);
  }
  if (hash(seed + 93) > .35) {
    const tx = x + r * .58;
    rect(c, tx, y - 11, 1, 9, p.cap);
    rect(c, tx - 3, y - 12, 7, 2, '#9b6c9f');
    rect(c, tx - 2, y - 14, 4, 2, '#a17aaf');
  }
}

export function drawEdenParallax(c: Ctx, cam: Cam, time: number, reduce: boolean): void {
  const t = reduce ? 0 : time;
  for (const [k, p] of strata.entries()) {
    const ox = cam.x * p.x;
    const oy = (cam.y + 150) * p.y;
    const minX = Math.floor((ox - 72) / p.sx);
    const minY = Math.floor((oy - 93) / p.sy);
    const maxX = Math.ceil((ox + VIEW_W + 72) / p.sx);
    const maxY = Math.ceil((oy + VIEW_H + 18) / p.sy);
    for (let col = minX; col <= maxX; col++) {
      for (let row = minY; row <= maxY; row++) {
        const seed = Math.imul(col + 331, 683) ^ Math.imul(row + 89, 9371) ^ (131 * k);
        if (hash(seed + 8) < (k === 2 ? .57 : .46)) continue;
        const x = col * p.sx + hash(seed + 71) * p.sx - ox;
        const y = row * p.sy + hash(seed + 12) * p.sy - oy;
        const bob = t ? 1.8 * Math.sin(t * .49 + hash(seed + 49) * TAU) : 0;
        const r = (18 + hash(seed + 93) * 33) * p.scale;
        if (x + r < -6 || x - r > VIEW_W + 6 || y < -90 || y > VIEW_H + 16) continue;
        island(c, Math.round(x), Math.round(y + bob), r, seed, p, k === 0);
      }
    }
  }
  for (let i = 0; i < 33; i++) {
    const x = wrap(hash(i * 31 + 58) * VIEW_W - cam.x * .57 + t * (2 + 2 * hash(i + 5)), VIEW_W);
    const y = wrap(hash(i * 29 + 95) * VIEW_H - cam.y * .4 - t * 3, VIEW_H);
    dot(c, Math.min(VIEW_W - 1, x), Math.min(VIEW_H - 1, y), i % 7 ? '#a29ccc62' : '#afd3c98a');
  }
}

