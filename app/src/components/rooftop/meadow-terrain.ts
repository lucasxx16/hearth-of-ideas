
import type { Platform } from '../../rooftop/physics';
import { stroke, type Cam } from './rain-industrial';
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { disc, dot, hash, rect, type Ctx } from './pixel';

// Each landing strip begins at (x, y) and ends at x + width. Supports and
// ropes can overhang but never add a second bright, falsely walkable edge.
const ROCK = ['#233b47', '#2e4c53', '#3d5b60', '#4c6a68', '#577775'] as const;
const MOSS = ['#5e764b', '#819952', '#aabb68', '#dce69a'] as const;
const BARK = ['#3b3734', '#59483a', '#785b43', '#a17e54'] as const;

function grass(ctx: Ctx, x: number, y: number, w: number, seed: number, t: number): void {
  rect(ctx, x, y, w, 1, MOSS[3]);
  rect(ctx, x, y + 1, w, 2, MOSS[2]);
  rect(ctx, x + 1, y + 3, w - 2, 1, MOSS[0]);
  for (let a = 2; a < w - 2; a++) {
    const v = hash(seed + a * 71);
    if (v < .63) continue;
    const bend = Math.round(Math.sin(t * 1.8 + a * .22));
    stroke(ctx, x + a, y + 1, x + a + 1 + bend, y - 1 - Math.floor(v * 4), v > .85 ? MOSS[2] : MOSS[1]);
    if (v > .97) dot(ctx, x + a + 1 + bend, y - 5, '#f1d681');
  }
}

const CLIFF_LEFT = -92;
const CLIFF_RIGHT = 267;

// Small, original pixel-art decals adapted to this palette and to the moving
// camera, not a tiled image. Anchors are stable in world coordinates.
function flankEdge(worldY: number, side: number): number {
  const level = Math.floor(worldY / 26);
  const phase = worldY - level * 26;
  const rhythm = hash(level * 421 + side * 1877);
  const shelf = phase < 7 ? 7 - phase * .74 : phase > 18 ? (phase - 18) * .65 : 0;
  const longBend = Math.sin(worldY * .038 + side * .9) * 3 + Math.sin(worldY * .081) * 1.6;
  return Math.round(5 + rhythm * 6 + shelf * (rhythm > .42 ? 1 : -.6) + longBend);
}

function fern(ctx: Ctx, x: number, y: number, direction: number, size: number): void {
  const shade = '#334f48';
  const green = '#75885e';
  const tip = '#90a072';
  for (let branch = -1; branch <= 1; branch++) {
    const tx = x + direction * (size * .55 + branch * size * .52);
    const ty = y - size + Math.abs(branch) * size * .26;
    stroke(ctx, x, y, tx, ty, shade, 2);
    stroke(ctx, x, y - 1, tx, ty, green);
    for (let i = 1; i < 5; i++) {
      const p = i / 5;
      const xx = x + (tx - x) * p;
      const yy = y + (ty - y) * p;
      const spread = (1 - p) * size * .39 + 1;
      stroke(ctx, xx, yy, xx - spread, yy - 2, i > 2 ? tip : green);
      stroke(ctx, xx, yy - 1, xx + spread, yy - 3, green);
    }
  }
}

function ivy(ctx: Ctx, x: number, y: number, seed: number, side: number): void {
  for (let strand = 0; strand < 3; strand++) {
    const length = 8 + Math.floor(hash(seed + strand * 53) * 17);
    const phase = hash(seed + strand * 59) * 4;
    const offset = (strand - 1) * 5;
    for (let d = 0; d < length; d++) {
      const xx = x + offset + Math.floor(Math.sin(d * .21 + phase) * (1 + d * .16)) + side * Math.floor(d * .12);
      dot(ctx, xx, y + d, d < 3 ? '#7c9063' : '#536e50');
      if ((d + strand) % 4 === 1) {
        const flip = d % 8 > 3 ? 1 : -1;
        rect(ctx, xx - (flip < 0 ? 2 : 0), y + d, 3, 1, '#42614c');
        dot(ctx, xx + 2 * flip, y + d - 1, '#8d9c6d');
      }
    }
  }
}

const FLANK_BEDS = ['#345056', '#3d5b5b', '#486560', '#405f5e', '#526b61', '#39575a'] as const;
const FACES = ['#304951', '#53746c', '#456760', '#2e4b52', '#506a64'] as const;

export function drawMeadowFlanks(ctx: Ctx, cam: Cam): void {
  // Keep the middle landscape untouched: everything behind the contour is
  // opaque rock, and only the sparse vegetation can protrude a few pixels.
  const top = Math.round(cam.y);
  for (const side of [-1, 1]) {
    const wall = side < 0 ? CLIFF_LEFT : CLIFF_RIGHT;
    const near = Math.round(wall - cam.x);
    if (side < 0 ? near < -22 : near > VIEW_W + 22) continue;
    const edgeAt = (wy: number) => near + side * flankEdge(wy, side);
    const into = (depth: number) => side * depth;
    ctx.save();
    ctx.beginPath();
    for (let y = 0; y < VIEW_H; y++) {
      const edge = edgeAt(top + y);
      const l = side < 0 ? 0 : Math.max(0, edge);
      const r = side < 0 ? Math.min(VIEW_W, edge) : VIEW_W;
      if (r > l) ctx.rect(l, y, r - l, 1);
    }
    ctx.clip();

    for (let y = 0; y < VIEW_H; y++) {
      const wy = top + y;
      const edge = edgeAt(wy);
      const band = Math.floor(wy / 17);
      const p = wy - band * 17;
      const key = band * 997 + side * 179;
      const bedding = FLANK_BEDS[Math.floor(hash(key) * FLANK_BEDS.length)];
      rect(ctx, side < 0 ? 0 : edge, y, side < 0 ? edge : VIEW_W - edge, 1, bedding);
      const widths = [6 + Math.round(hash(key + 1) * 8), 12 + Math.round(hash(key + 2) * 13), 16 + Math.round(hash(key + 3) * 25)];
      let depth = 0;
      for (let j = 0; j < widths.length; j++) {
        const faceW = widths[j] + Math.round((p - 8) * (.17 + j * .07));
        const shift = Math.round(Math.sin(wy * .16 + j * 2) * (1 + j));
        const from = edge + into(depth + shift);
        const color = FACES[(Math.floor(hash(key + 30 + j) * FACES.length) + (p > 13 ? 2 : 0)) % FACES.length];
        rect(ctx, side < 0 ? from - faceW : from, y, faceW, 1, color);
        depth += faceW - 1;
      }
      if (p === 0 || p === 14) {
        const len = 7 + Math.floor(hash(key + 40) * 34);
        const from = edge + into(Math.round(hash(key + 50) * 24));
        rect(ctx, side < 0 ? from - len : from, y, len, 1, p === 0 ? '#203e48' : '#6c8171');
      }
      const edgeLight = p < 4 || flankEdge(wy, side) + 1 < flankEdge(wy + 1, side);
      dot(ctx, edge + (side < 0 ? -1 : 0), y, edgeLight ? '#668678' : '#284e55');
    }

    // Most seams are bare. A few shaded chamfers, collapsed cracks, and
    // occasional ochre lichen make identifiable shapes, not confetti noise.
    for (let row = Math.floor((top - 25) / 22); row <= Math.floor((top + VIEW_H + 5) / 22); row++) {
      const seed = row * 193 + side * 4327;
      const wy = row * 22 + Math.floor(hash(seed) * 9);
      const y = wy - top;
      const edge = edgeAt(wy);
      for (let j = 0; j < 3; j++) {
        const v = seed + j * 127;
        const xx = edge + into(6 + j * 23 + Math.floor(hash(v + 11) * 18));
        const short = 6 + Math.floor(hash(v + 42) * 15);
        const bend = xx + into(3 + Math.floor(hash(v + 24) * 7));
        if (hash(v + 14) < .77) {
          stroke(ctx, xx, y, bend, y + 5, '#263f469a');
          stroke(ctx, bend, y + 5, bend + into(short), y + 7, '#2f494e');
          stroke(ctx, bend + into(2), y + 6, bend + into(short - 2), y + 8, '#708577');
        }
        if (hash(v + 222) > .42) {
          for (let k = 0; k < 8; k++) {
            const px = xx + into(Math.round(hash(v + k * 17) * (6 + j * 2)));
            const py = y + 2 + Math.round(hash(v + k * 67) * 7);
            rect(ctx, px, py, 1 + k % 2, 1, k % 3 ? '#829269' : '#9b9a6d');
          }
        }
      }
    }
    ctx.restore();

    for (let row = Math.floor((top - 38) / 43); row <= Math.floor((top + VIEW_H + 12) / 43); row++) {
      const seed = row * 761 + side * 397;
      const wy = row * 43 + 3 + Math.round(hash(seed + 7) * 15);
      const y = wy - top;
      const x = edgeAt(wy) + into(3 + Math.floor(hash(seed + 23) * 9));
      const style = hash(seed + 29);
      if (style < .46) {
        ivy(ctx, x, y, seed, side);
      } else if (style < .83) {
        fern(ctx, x, y + 6, -side, 7 + Math.round(hash(seed + 25) * 6));
        fern(ctx, x + into(8), y + 7, side, 6);
      } else {
        for (let i = 0; i < 3; i++) {
          const xx = x + into(i * 5);
          dot(ctx, xx, y + 4 + i, '#b0a583');
          rect(ctx, xx - 1, y + 2 + i, 3, 2, i === 1 ? '#a48c67' : '#8e765e');
        }
      }
    }
  }
}


function shelf(ctx: Ctx, p: Platform, x: number, y: number, w: number, side: number, seed: number, t: number): void {
  const outer = side < 0 ? x : x + w;
  const span = w + 37;
  const h = 75 + Math.round(hash(seed) * 27);
  // Broad wedges and horizontal seams read as a sliced face of the mountain,
  // not a shallow platform with a trapezoid nose.
  for (let d = 2; d < h; d++) {
    const k = Math.floor(d / 6);
    const wallOut = 15 + Math.floor(k * 2 + hash(seed + k * 31) * 8);
    const tail = d > h - 20 ? Math.floor((d - (h - 20)) * .78) : 0;
    const worldOuter = side < 0 ? p.x : p.x + w;
    const toRock = Math.max(wallOut, Math.abs((side < 0 ? CLIFF_LEFT : CLIFF_RIGHT) - worldOuter) + 12);
    // Step the platform's underside out into its bank; never extend the
    // playable bright lip sideways beyond the body collision.
    const tieIn = Math.min(1, Math.max(0, (d - 6) / 38));
    const atWall = Math.max(wallOut - tail, Math.floor(tieIn * toRock));
    const bite = Math.min(w + atWall - 2, Math.floor(d * .61) + (d > 15 ? 7 : 0) + (d > 43 ? 13 : 0) + tail * 2);
    const l = side < 0 ? outer - atWall : x + bite;
    const right = side < 0 ? x + w - bite : outer + atWall;
    const base = d > h * .72 ? ROCK[0] : d > h * .7 ? ROCK[1] : d > 39 ? ROCK[2] : d > 36 ? ROCK[1] : d > 11 ? ROCK[3] : ROCK[4];
    rect(ctx, l, y + d, right - l, 1, base);
    if (d > 4 && d % 13 < 3) {
      const nub = Math.min(right - l - 2, 6 + Math.floor(hash(seed + d) * span * .5));
      const start = l + 1 + Math.floor(hash(seed + d * 9) * Math.max(0, right - l - nub - 2));
      rect(ctx, start, y + d, nub, 1, d % 5 ? '#24474580' : '#78928055');
    }
    if (d > 4 && d < 70) {
      // Broken strata: oblique dark seam behind a small sunlit face.
      const flank = side < 0 ? right - 1 : l;
      const facet = Math.min(right - l - 2, 5 + (d % 14) + Math.round(hash(seed + Math.floor(d / 14)) * 8));
      if (facet > 0) {
        rect(ctx, side < 0 ? flank - facet : flank + 1, y + d, facet, 1, d % 14 < 6 ? '#273e4680' : '#577e7652');
      }
      dot(ctx, flank, y + d, ROCK[1]);
    }
    if (d > 12 && d < 64) {
      // Angle the close fissure across multiple beds. Broken chips and
      // lichen here keep the shelf's own face tied to the outer cliff art.
      const shadeFrom = side < 0 ? right - 3 : l + 3;
      const split = shadeFrom + side * (7 + Math.floor(d * .28) + Math.floor(d / 19) * 5);
      if (split > l + 3 && split < right - 3) {
        rect(ctx, split - 1, y + d, d % 7 < 4 ? 3 : 2, 1, '#304954');
        if (d % 5 < 3) dot(ctx, split + 2, y + d, '#637f72');
        if (d % 11 === 0) {
          const grit = Math.floor(hash(seed + d * 109) * 6);
          rect(ctx, split + side * 4 - 2, y + d + 1, 2 + grit, 1, '#708969');
        }
      }
      if (d % 9 === 4) {
        const px = l + Math.floor((right - l) * (.24 + hash(seed + d * 183) * .46));
        dot(ctx, px, y + d, '#7b8a69');
        rect(ctx, px + 1, y + d + 1, 2, 1, '#899475');
      }
    }

    if (d > 6 && d < 25 && d % 3 === 0) {
      dot(ctx, side < 0 ? right - 4 : l + 3, y + d, MOSS[0]);
    }
  }
  // Side pockets hold scrub. Keep everything above the shelf itself sparse.
  for (let i = 0; i < 22; i++) {
    const r = hash(seed + 140 + i * 11);
    const xx = side < 0 ? outer - 1 + r * 19 : outer + 1 - r * 19;
    const yy = y + 6 + (i % 4) * 2;
    rect(ctx, xx - 3, yy, 5 + Math.round(r * 3), 1, i % 3 === 0 ? MOSS[0] : '#657c565c');
  }
  // Moss tassels hang under the shelf, breaking up the man-made-looking rim.
  for (let i = 5; i < w - 5; i += 6) {
    const v = hash(seed + 700 + i);
    if (v < .46) continue;
    const n = 2 + Math.floor(v * 7);
    stroke(ctx, x + i, y + 3, x + i + (i % 3 ? 1 : -1), y + n + 3, '#728749');
    if (v > .8) dot(ctx, x + i + 1, y + 7, '#b0b663');
  }
  grass(ctx, x, y, w, seed, t);
}

function root(ctx: Ctx, x: number, y: number, w: number, side: number, seed: number): void {
  const outer = side < 0 ? x : x + w;
  const s = (a: number) => outer - side * a;
  // A gnarled trunk grows out of the root; this is behind its flat contact edge.
  const bough = Math.floor(hash(seed + 13) * 10);
  for (let d = -19; d < 58; d++) {
    const o = Math.round(-7 - Math.sin((d + bough) * .045) * 4 - Math.max(0, d - 21) * .28);
    const tw = Math.max(1, 6 + Math.floor(Math.max(0, d + 9) * .2) - Math.max(0, d - 42));
    rect(ctx, s(o) - tw / 2, y + d, tw, 1, BARK[0]);
    rect(ctx, s(o) - tw / 2 + 1, y + d, Math.ceil(tw * .6), 1, d % 5 < 2 ? BARK[1] : BARK[2]);
    if (d % 7 === 0) dot(ctx, s(o + 1), y + d, BARK[3]);
  }
  stroke(ctx, s(1), y + 12, s(-19), y + 37, BARK[0], 4);
  stroke(ctx, s(5), y + 12, s(-13), y + 37, BARK[1], 2);
  stroke(ctx, s(11), y + 11, s(-2), y + 28, BARK[0], 3);
  stroke(ctx, s(-20), y + 38, s(-29), y + 47, BARK[1], 2);
  stroke(ctx, s(-22), y + 42, s(-9), y + 54, BARK[1], 3);
  stroke(ctx, s(-3), y - 8, s(-13), y - 18, BARK[1], 2);
  for (let i = 0; i < 8; i++) {
    const r = hash(seed + 66 + i * 13);
    disc(ctx, s(-15 + i * 1.8), y - 14 - r * 9, 1 + Math.floor(r * 3), i % 3 ? '#749660' : '#9cb774');
  }
  for (let a = 0; a < w; a++) {
    const f = 1 - a / w;
    const d = Math.max(2, Math.round(3 + (w > 46 ? 20 : 14) * f * f + Math.sin(a * .31) * 2));
    const xx = side < 0 ? x + a : x + w - 1 - a;
    rect(ctx, xx, y + 1, 1, d, BARK[0]);
    rect(ctx, xx, y + 1, 1, Math.max(1, d - 2), a % 7 > 3 ? BARK[1] : BARK[2]);
    if (a % 5 < 2 && d > 8) dot(ctx, xx, y + 5 + hash(seed + a) * 3, '#a18156');
  }
  rect(ctx, x, y, w, 1, '#d4bd80');
  for (let i = 5; i < w - 3; i += 6) {
    if (hash(seed + i) < .45) rect(ctx, x + i, y + 1, 4, 2, MOSS[1]);
  }
  // Tufts stay off the walkable line at the outer trunk end.
  for (let i = 0; i < 5; i++) {
    const lx = s(-8 + i * 2);
    stroke(ctx, lx, y - 9 + (i % 2) * 2, lx - 4, y - 12 + i, '#73905a', 2);
  }
}

function bridge(ctx: Ctx, x: number, y: number, w: number, side: number, waterfall: boolean, seed: number, t: number): void {
  if (waterfall) {
    const wx = side < 0 ? x + 13 : x + w - 27;
    const h = 59;
    // Water spills from a shaded cleft into a little plunge pool. Its colors
    // are softer than the deck so the eye does not interpret it as a hazard.
    // Outflow notch and its little source cliff, not a rectangular water column from thin air.
    for (let d = 0; d < 39; d++) {
      const s = Math.round(d * .73);
      const n = 16 + Math.min(15, d) - Math.max(0, d - 27);
      const xx = side > 0 ? wx + 5 + s : wx + 6 - s - n;
      const yy = y - 28 + d;
      rect(ctx, xx, yy, n, 1, d < 4 ? '#6d927f' : d < 18 ? '#547a74' : '#466b69');
      if (d % 6 === 2) rect(ctx, xx + 3, yy, n - 5, 1, '#8caa864a');
    }
    rect(ctx, wx - 2, y - 20, 14, 3, '#6f9283');
    rect(ctx, wx - 3, y - 17, 16, 17, '#518689');
    rect(ctx, wx, y - 20, 12, 30, '#79aca5');
    rect(ctx, wx + 1, y - 19, 9, h + 19, '#74a5aa');
    rect(ctx, wx + 8, y - 14, 5, h + 10, '#548489');
    for (let i = 0; i < 15; i++) {
      const yy = y - 16 + (hash(seed + i * 11) * h + t * (22 + i)) % (h + 10);
      const xx = wx + 1 + Math.floor(hash(seed + i * 13) * 10);
      rect(ctx, xx, yy, 1, 2 + i % 6, i % 3 === 0 ? '#bdd5bb' : '#8cbcb3');
    }
    disc(ctx, wx + 6, y + h - 4, 7, '#8cb2a5');
    for (let i = 0; i < 6; i++) {
      const r = hash(seed + i);
      rect(ctx, wx - 5 + r * 22, y + h - 5 + i % 5, 3 + i % 4, 1, '#b9d0b7');
    }
    for (let d = 0; d < 8; d++) {
      rect(ctx, wx - 10 + d * 2, y + h + 2 + d, 30 - d * 3, 1, d < 2 ? '#739e9a' : '#557c79');
    }
  }
  // Abutments below the straight deck. The lower ropes sag while the actual
  // moving path stays level; no handrail across the upper body of the fish.
  for (let a = 0; a < 13; a++) {
    const ledge = 10 - Math.floor(a * .55);
    rect(ctx, x - 5 + Math.floor(a / 4), y + 4 + a, ledge, 1, a < 5 ? ROCK[3] : ROCK[1]);
    rect(ctx, x + w - ledge + 5 - Math.floor(a / 4), y + 4 + a, ledge, 1, a < 5 ? ROCK[3] : ROCK[1]);
  }
  for (let a = 1; a < w - 1; a++) {
    const u = a / w;
    const dy = Math.round(5 + u * (1 - u) * 36);
    dot(ctx, x + a, y + dy, BARK[0]);
    dot(ctx, x + a, y + dy - 1, '#aa8960');
    if (a % 7 === 0) rect(ctx, x + a, y + 5, 1, dy - 5, '#81684b');
  }
  rect(ctx, x, y, w, 1, '#ead09a');
  rect(ctx, x, y + 1, w, 4, BARK[2]);
  rect(ctx, x + 1, y + 5, w - 2, 1, BARK[0]);
  for (let a = 0; a < w; a += 5) {
    dot(ctx, x + a, y + 1, '#cfaa75');
    rect(ctx, x + a, y + 2, 1, 2, BARK[1]);
  }
  for (const xx of [x + 2, x + w - 3]) {
    rect(ctx, xx - 1, y - 4, 3, 14, BARK[0]);
    rect(ctx, xx, y - 4, 1, 9, '#a7865b');
    rect(ctx, xx - 1, y + 4, 3, 1, '#cfaa75');
  }
}

export function drawMeadowTerrain(ctx: Ctx, p: Platform, x: number, y: number, t: number): void {
  const terrain = p.meadow;
  const seed = p.id * 191;
  // Final home segments remain undecorated timber. The route back should
  // never spawn an unattached waterfall or a decorative column above the roof.
  if (!terrain) {
    rect(ctx, x, y, p.w, 1, '#d4bd80');
    rect(ctx, x, y + 1, p.w, 4, BARK[2]);
    rect(ctx, x + 2, y + 5, p.w - 4, 2, BARK[0]);
    for (let i = 5; i < p.w - 4; i += 8) {
      dot(ctx, x + i, y + 2, '#cea877');
      rect(ctx, x + i, y + 3, 1, 2, BARK[1]);
    }
    return;
  }
  if (terrain.kind === 'shelf') shelf(ctx, p, x, y, p.w, terrain.side, seed, t);
  else if (terrain.kind === 'root') root(ctx, x, y, p.w, terrain.side, seed);
  else bridge(ctx, x, y, p.w, terrain.side, !!terrain.waterfall, seed, t);
}

/** Thin foreground lip at the exact collision plane, even under a cliff face. */
export function drawMeadowTread(ctx: Ctx, p: Platform, x: number, y: number): void {
  const kind = p.meadow?.kind;
  const color = kind === 'shelf' ? MOSS[3] : kind === 'bridge' ? '#ead09a' : '#d4bd80';
  rect(ctx, x, y, p.w, 1, color);
  rect(ctx, x, y + 1, p.w, 2, kind === 'shelf' ? MOSS[2] : BARK[2]);
  for (let i = 2; i < p.w - 1; i += kind === 'bridge' ? 7 : 5) {
    if (kind === 'bridge' || hash(p.id * 191 + i) > .56) {
      dot(ctx, x + i, y + 2, kind === 'shelf' ? MOSS[0] : BARK[1]);
    }
  }
}
