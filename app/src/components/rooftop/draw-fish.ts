// Original rooftop-only pixel redraw of the Hearth's small fish.
import type { FishLook } from '../../rooftop/session';
import { dot, outline, rect, type Ctx } from './pixel';

export const FISH_SPRITE = { w: 58, h: 64, ox: 30, oy: 48 } as const;
type P = readonly [number, number];
type Eyes = 'open' | 'blink' | 'wide' | 'dizzy';
type Mouth = 'smile' | 'o' | 'effort';

interface Pose {
  sway: number;
  bob: number;
  lean: number;
  flow: number;
  flare: number;
  nearFoot: P;
  farFoot: P;
  nearHand: P;
  farHand: P;
  eyes: Eyes;
  mouth: Mouth;
}

const Ink = '#252446';
const Blue = ['#293c83', '#355bb5', '#4f83d7', '#74b3ed', '#b6dfff'] as const;
const Silk = ['#31234e', '#54316e', '#78468f', '#a85da2', '#d687b8'] as const;
const Gold = ['#a46b40', '#dfa45a', '#ffe49c'] as const;
const Skin = ['#df956f', '#f7ba91', '#ffd7b5', '#ffebce'] as const;

function pose(look: FishLook, time: number): Pose {
  const idle: Pose = {
    sway: Math.sin(time * 2.25), bob: 0, lean: 0, flow: 0, flare: 0,
    nearFoot: [3, 0], farFoot: [-3, 0], nearHand: [6, -10], farHand: [-5, -11],
    eyes: time % 3.5 < .115 ? 'blink' : 'open', mouth: 'smile',
  };
  switch (look.anim) {
    case 'idle':
      return { ...idle, bob: -.45 + Math.sin(time * 2.3) * .8, flow: Math.sin(time * 2.25 - .6) * .8 };
    case 'run': {
      const speed = Math.min(1, look.speed ?? 1);
      const phase = look.runPhase;
      const stride = Math.sin(phase) * (3 + speed * 5);
      const lift = Math.cos(phase);
      const drag = Math.sin(phase - .8);
      return { ...idle, sway: drag, bob: -Math.abs(lift) * 2.15,
        lean: 1 + speed * 2.5, flow: 2 + speed * 3 + drag * 2, flare: 1 + lift * 1.5,
        nearFoot: [stride, -Math.max(0, lift) * 6],
        farFoot: [-stride, -Math.max(0, -lift) * 5],
        nearHand: [5 - stride * .76, -11 - lift * 2],
        farHand: [-2 + stride * .64, -12 + lift * 1.8] };
    }
    case 'rise': {
      const power = Math.min(1, Math.max(0, -(look.vy ?? -220) / 270));
      return { ...idle, sway: 1.1 - power, bob: -1.5, lean: 1 + power * 2,
        flow: 1 + power * 4, flare: 1 + power * 3,
        nearFoot: [7 - power * 4, -3 - power * 4], farFoot: [-4 - power * 2, -4 - power * 2],
        nearHand: [10 - power * 3, -16 - power * 7], farHand: [-5 - power, -12 + power * 5],
        mouth: 'effort', eyes: 'open' };
    }
    case 'fall': {
      const power = Math.min(1, Math.max(0, (look.vy ?? 190) / 280));
      return { ...idle, sway: -.5 - power * .7, bob: -1, lean: 1 - power * 2,
        flow: 2 - power * 5, flare: 1 - power * 7,
        nearFoot: [6 + power * 2, -3 + power * 3], farFoot: [-5 - power, -4 + power * 4],
        nearHand: [10 + power * 2, -17 + power * 5], farHand: [-6 - power * 3, -13 - power * 4],
        mouth: 'o', eyes: 'wide' };
    }
    case 'dash':
      return { ...idle, sway: -1, lean: 5, flow: 9, flare: 0,
        nearFoot: [-6, -4], farFoot: [-9, -1], nearHand: [1, -13], farHand: [-8, -10], mouth: 'effort', eyes: 'open' };
    case 'pop':
      return { ...idle, flow: 0, flare: 5, bob: -1, nearFoot: [2, -4], farFoot: [-3, -3],
        nearHand: [7, -22], farHand: [-5, -22], mouth: 'o', eyes: 'wide' };
    case 'crouch':
      return { ...idle, bob: 3, lean: 1, flow: 0, flare: 4, nearFoot: [5, 0], farFoot: [-5, 0],
        nearHand: [9, -9], farHand: [-6, -9], eyes: 'blink' };
    case 'dizzy':
      return { ...idle, lean: Math.round(Math.sin(time * 9) * 2), sway: 1,
        nearHand: [9, -16], farHand: [-10, -16], mouth: 'o', eyes: 'dizzy' };
    case 'tumble':
      return { ...idle, sway: -2, flare: -2, flow: 2, nearFoot: [6, -4], farFoot: [-5, -5],
        nearHand: [11, -20], farHand: [-9, -19], mouth: 'o', eyes: look.dizzy ? 'dizzy' : 'blink' };
    case 'dive':
      return { ...idle, flow: 0, flare: 2, nearFoot: [2, -1], farFoot: [-2, 0],
        nearHand: [7, -22], farHand: [-6, -22], eyes: look.dizzy ? 'dizzy' : 'blink' };
  }
}

/** Keep momentum in the coat and limbs across state changes. Shoes are
 * constrained separately, so easing never makes a grounded character float. */
export class FishMotion {
  private previous: Pose | null = null;

  sample(look: FishLook, time: number, dt: number): Pose {
    const next = pose(look, time);
    const impact = look.landing ?? 0;
    next.bob += impact * 3;
    next.lean += impact * 1.4;
    next.flow -= impact * 2;
    const prev = this.previous ?? next;
    const k = 1 - Math.exp(-24 * Math.max(.001, dt));
    const mix = (a: number, b: number) => a + (b - a) * k;
    const limb = (a: P, b: P): P => [mix(a[0], b[0]), mix(a[1], b[1])];
    const result: Pose = {
      ...next,
      sway: mix(prev.sway, next.sway), bob: mix(prev.bob, next.bob),
      lean: mix(prev.lean, next.lean), flow: mix(prev.flow, next.flow), flare: mix(prev.flare, next.flare),
      nearHand: limb(prev.nearHand, next.nearHand), farHand: limb(prev.farHand, next.farHand),
      nearFoot: limb(prev.nearFoot, next.nearFoot), farFoot: limb(prev.farFoot, next.farFoot),
    };
    this.previous = result;
    if (!look.grounded) return result;
    const base = Math.max(result.nearFoot[1], result.farFoot[1]);
    const fit = (p: P): P => {
      const bounds = look.support;
      const left = bounds && (look.facing > 0 ? bounds.left : -bounds.right);
      const right = bounds && (look.facing > 0 ? bounds.right : -bounds.left);
      const x = left === undefined || right === undefined ? p[0] : Math.max(left + 1, Math.min(right - 1, p[0]));
      return [x, p[1] - base];
    };
    return { ...result, nearFoot: fit(result.nearFoot), farFoot: fit(result.farFoot) };
  }
}

// Scan-convert polygons at native resolution; avoids CSS/vector antialias halos.
function fill(ctx: Ctx, ox: number, oy: number, vertices: readonly P[], color: string): void {
  const minY = Math.floor(Math.min(...vertices.map((v) => v[1])));
  const maxY = Math.ceil(Math.max(...vertices.map((v) => v[1])));
  for (let y = minY; y < maxY; y++) {
    const intersections: number[] = [];
    const sy = y + .5;
    for (let k = 0; k < vertices.length; k++) {
      const a = vertices[k]!;
      const b = vertices[(k + 1) % vertices.length]!;
      if (sy < Math.min(a[1], b[1]) || sy >= Math.max(a[1], b[1])) continue;
      intersections.push(a[0] + (sy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      const l = Math.round(intersections[i]!);
      const r = Math.round(intersections[i + 1]!);
      rect(ctx, ox + l, oy + y, r - l, 1, color);
    }
  }
}

export function paintFish(ctx: Ctx, look: FishLook, t: number, motion?: FishMotion, dt = 1 / 60): void {
  const { w, h, ox, oy } = FISH_SPRITE;
  ctx.clearRect(0, 0, w, h);
  const p = motion?.sample(look, t, dt) ?? pose(look, t);
  const { lean: L, bob: Y, flow: f, flare: v } = p;
  const at = (vertices: readonly P[], color: string, x = 0, y = 0) => fill(ctx, ox + x, oy + y, vertices, color);
  const line = (x1: number, y1: number, x2: number, y2: number, col: string, thickness = 1) => {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2))));
    for (let i = 0; i <= steps; i++) rect(ctx, ox + x1 + (x2 - x1) * i / steps, oy + y1 + (y2 - y1) * i / steps, thickness, thickness, col);
  };
  const r = (x: number, y: number, width: number, height: number, color: string) => rect(ctx, ox + x, oy + y, width, height, color);
  const d = (x: number, y: number, color: string) => dot(ctx, ox + x, oy + y, color);

  // Fish tail and the longer locks are different materials and beat independently.
  const finX = -9 - Math.round(f * .54);
  const finY = -6 + Y + Math.round(p.sway * 2) + Math.round(v / 2);
  at([[5,-6],[1,-3],[-4,-5],[-8,-5],[-9,-3],[-7,0],[-3,1],[-5,5],[-5,8],[0,7],[5,2]], Blue[1], finX, finY);
  at([[0,-2],[-5,-4],[-8,-3],[-5,-1],[0,0],[-4,5],[-4,7],[0,6],[4,2]], Blue[2], finX, finY);
  at([[-1,-2],[-6,-3],[-4,-1],[1,0],[-2,4],[-2,6],[2,2]], Blue[3], finX, finY);
  d(finX - 5, finY - 2, Blue[4]);

  const hairX = L - 1, hairY = Y;
  at([[-6,-29],[3,-28],[4,-14],[0,-9],[-2-f,-9+v],[-4-f,-11+v],[-8-f,-10+v],
    [-12-f,-12+v],[-11-f,-15+v],[-9-f,-13+v],[-8-f,-16+v],[-10-f*.6,-18],[-9,-25]], Blue[0], hairX, hairY);
  at([[-6,-28],[-4,-26],[-5,-23],[-6,-21],[-7-f*.6,-18],[-6-f,-14+v],[-9-f,-12+v],
    [-12-f,-13+v],[-9-f,-11+v],[-5-f,-12+v],[-3-f*.7,-17],[-5,-21],[-3,-26]], Blue[1], hairX, hairY);
  at([[-5,-26],[-6,-22],[-8-f*.65,-18],[-7-f,-14+v],[-9-f,-13+v],[-10-f,-13+v],[-8-f,-15+v],
    [-9-f*.65,-18],[-7,-22]], Blue[2], hairX, hairY);
  at([[-4,-25],[-1,-23],[-3,-18],[-2-f*.9,-13+v],[-4-f,-10+v],[-7-f,-12+v],
    [-4-f,-13+v],[-5-f*.55,-17],[-4,-22]], Blue[2], hairX, hairY);
  d(hairX - 7 - Math.round(f * .65), hairY - 19, Blue[3]);
  d(hairX - 4 - Math.round(f * .9), hairY - 13 + v, Blue[3]);

  const torso = Math.round(L * .65);
  function arm(hand: P, far: boolean): void {
    const [hx, hy] = hand;
    const sx = torso + (far ? -4 : 3);
    const sy = Y - 16;
    const ex = (sx + hx) / 2 + (far ? -1 : 1);
    const ey = (sy + hy) / 2 + 1;
    line(sx, sy, ex, ey, Silk[0], 4);
    line(ex, ey, hx, hy, far ? Silk[1] : Silk[2], 3);
    line(sx, sy - 1, ex, ey - 1, far ? Silk[2] : Silk[3], 2);
    r(hx-1, hy, 4, 3, far ? Skin[1] : Skin[2]);
    d(hx + 1, hy, far ? Skin[2] : Skin[3]);
    d(hx+2, hy+2, Skin[0]);
  }
  arm(p.farHand, true);
  function leg(foot: P, far: boolean): void {
    const [fx, fy] = foot;
    const hx = torso + (far ? -2 : 2);
    const hy = -8 + Y;
    const kx = Math.round((fx + hx) / 2 + (far ? -1 : 1));
    const ky = Math.round((fy + hy) / 2) - 1;
    line(hx-1, hy, kx-1, ky, far ? '#b3a3ca' : '#e6d9ef', 3);
    line(kx-1, ky, fx-1, fy-3, far ? '#b3a3ca' : '#e6d9ef', 3);
    r(kx-1, ky+1, 3, 1, far ? '#775a9b' : '#a37cb4');
    r(fx-1, fy-4, 3, 1, far ? '#9580a9' : '#926cac');
    at([[-2,-3],[1,-3],[3,-2],[4,-1],[4,0],[-2,0]], far ? Silk[0] : '#492e60', fx, fy);
    r(fx, fy-2, 2, 1, far ? '#775a9b' : Silk[3]);
    r(fx, fy-1, 3, 1, far ? Gold[0] : Gold[1]);
  }
  leg(p.farFoot, true);
  leg(p.nearFoot, false);

  // Flared star cape over a waist with the fish brooch and contrasting curled cuffs.
  const hem = Math.round(f * .36);
  at([[-4,-18],[4,-18],[5,-13],[3,-11],[6,-8],[8,-6],[4,-6],[3,-5],[-1,-6],[-6-hem,-5],
    [-9-hem,-7],[-5,-11],[-6,-13]], Silk[0], torso, Y);
  at([[-3,-17],[3,-17],[3,-13],[2,-11],[6,-7],[3,-6],[0,-7],[-4,-6],[-6-hem,-6],[-5,-10],[-4,-13]],
    Silk[2], torso, Y);
  at([[-4,-12],[-2,-11],[-2,-8],[-4,-7],[-6-hem,-6],[-5,-9]], Silk[3], torso, Y);
  line(torso-8-hem, -7+Y, torso-5, -6+Y, Gold[1]);
  line(torso-1, -6+Y, torso+2, -7+Y, Gold[2]);
  line(torso+4, -6+Y, torso+6, -7+Y, Gold[1]);
  at([[-5,-17],[0,-18],[4,-16],[3,-13],[-2,-14],[-7,-12],[-8-hem,-13]], Silk[3], torso, Y);
  line(torso-7-hem, -13+Y, torso-3, -14+Y, Gold[1]);
  r(torso-2, -13+Y, 5, 1, Gold[0]);
  r(torso-1, -13+Y, 3, 1, Blue[3]);
  d(torso, -16+Y, Blue[4]);
  d(torso+1, -16+Y, Gold[2]);
  d(torso+2, -9+Y, Gold[2]);
  d(torso-4, -10+Y, Gold[1]);
  d(torso-3, -14+Y, Gold[2]);
  arm(p.nearHand, false);

  // Three-quarter face, curved cheek, one dominant bright blue eye.
  const H = L;
  at([[-6,-26],[-1,-28],[4,-27],[7,-25],[7,-22],[8,-21],[7,-20],[6,-18],[3,-17],[-2,-17],[-5,-19]], Ink, H, Y);
  at([[-5,-25],[-1,-27],[4,-26],[6,-24],[7,-22],[6,-20],[5,-18],[2,-18],[-2,-19],[-4,-21]], Skin[2], H, Y);
  r(H - 3, -25+Y, 8, 2, Skin[3]);
  r(H - 3, -20+Y, 2, 1, '#f1a899');
  d(H+5, -20+Y, '#ef9ca0');
  d(H+6, -22+Y, Skin[3]);
  const ey = -23 + Y;
  if (p.eyes === 'blink') {
    r(H+2, ey+1, 3, 1, Ink);
    d(H-1, ey+1, Ink);
  } else if (p.eyes === 'dizzy') {
    r(H+1, ey, 4, 1, Ink);
    d(H+1, ey+1, Ink); d(H+4, ey+1, Ink);
    r(H+1, ey+2, 4, 1, Ink);
    d(H+3, ey+1, '#e3bbff');
  } else {
    r(H+2, ey-1, 3, 1, '#21315b');
    r(H+2, ey, 3, 3, '#fffff5');
    r(H+3, ey, 2, 2, '#345aa0');
    d(H+4, ey+1, '#5bbde5');
    d(H+3, ey, '#ffffff');
    d(H-1, ey+1, p.eyes === 'wide' ? '#294d83' : '#845649');
  }
  d(H+4, -19+Y, p.mouth === 'o' ? '#995065' : '#a95863');
  if (p.mouth === 'o') d(H+4, -18+Y, '#aa5764');
  else if (p.mouth === 'smile') d(H+5, -19+Y, '#b76669');

  // Swept bangs plus pearl fin ears and the small blue bow from the hall art.
  at([[-7,-29],[4,-29],[7,-27],[7,-25],[5,-26],[4,-24],[2,-25],[0,-23],
    [-1,-24],[-3,-22],[-4,-23],[-4,-20],[-6,-19],[-7,-23]], Blue[0], H, Y);
  at([[-7,-28],[4,-28],[6,-26],[4,-26],[3,-25],[1,-26],[-1,-24],[-2,-25],[-4,-23],[-4,-25],[-6,-25]],
    Blue[2], H, Y);
  r(H-4, -27+Y, 4, 1, Blue[3]);
  d(H+1,-26+Y,Blue[3]);
  at([[-7,-23],[-10,-22],[-9,-20],[-7,-19],[-5,-21]], '#f2e2ee', H, Y);
  at([[-10,-22],[-8,-22],[-8,-20],[-9,-20]], '#b3aed8', H, Y);
  at([[-7,-25],[-9,-26],[-9,-23],[-7,-24],[-6,-23],[-5,-25]], '#72baf0', H, Y);
  d(H-7, -24+Y, Gold[2]);

  // Inverted iron bowl: recessed oval foot, sweeping metal facets and a wide
  // rolled rim. The reference has a foot-ring, not a pointed helmet or knob.
  const pot = H - (look.anim === 'dash' ? 1 : 0);
  at([[-11,-29],[-9,-30],[-8,-34],[-6,-37],[-3,-38],[4,-38],[7,-37],[9,-35],
    [10,-31],[12,-30],[12,-28],[8,-27],[-9,-27],[-11,-28]], '#333950', pot, Y);
  at([[-9,-30],[-7,-34],[-6,-36],[-2,-37],[4,-37],[7,-36],[8,-34],[9,-31],
    [8,-29],[-7,-28]], '#77839b', pot, Y);
  at([[-6,-35],[-4,-36],[-2,-36],[-4,-33],[-5,-30],[-8,-29],[-7,-33]], '#b7cee1', pot, Y);
  at([[-3,-32],[0,-35],[5,-36],[5,-34],[1,-32],[0,-30],[-3,-29]], '#a5b8ce', pot, Y);
  at([[3,-34],[5,-35],[7,-34],[8,-31],[7,-29],[4,-29],[5,-31]], '#596784', pot, Y);
  at([[-6,-36],[-4,-37],[5,-37],[7,-36],[5,-35],[-4,-35]], '#d9d7e6', pot, Y);
  r(pot-4, -36+Y, 9, 1, '#5b647f');
  r(pot-2, -36+Y, 7, 1, '#47526d');
  r(pot-9, -30+Y, 17, 1, '#bdc8d6');
  r(pot-10, -29+Y, 21, 1, '#efd6a9');
  r(pot-8, -28+Y, 17, 1, '#9397ad');
  r(pot-7, -29+Y, 9, 1, '#fff0ca');
  d(pot+10, -30+Y, '#e8dac1');
  d(pot-5, -34+Y, '#f6ffff');
  d(pot+2, -33+Y, '#e8eff2');

  outline(ctx, w, h, [28, 26, 53]);
}

/** Keep the sole/physics origin, mirror in motion and rotate around torso. */
export function blitFish(ctx: Ctx, off: HTMLCanvasElement, look: FishLook, x: number, y: number, alpha = 1): void {
  const { w, h, ox, oy } = FISH_SPRITE;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x), Math.round(y));
  const c = -17;
  if (look.rot !== 0) {
    ctx.translate(0, c);
    ctx.rotate(look.rot);
    ctx.translate(0, -c);
  }
  ctx.scale((look.facing < 0 ? -1 : 1) * (look.squash < 1 ? 1 + (1 - look.squash) * 0.6 : 1), look.squash);
  ctx.drawImage(off, -ox, -oy, w, h);
  ctx.restore();
}