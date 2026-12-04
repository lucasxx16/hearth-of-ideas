// 屋顶上的小粒子：落地尘土、冲刺残影火花、烟囱煤灰、🗿 砸下的碎石、复位与"接上回家路线"的金星。
// 只在渲染层，随机数不影响游戏逻辑。
import type { FxEvent } from '../../rooftop/session';
import { rect, type Ctx } from './pixel';
import type { Cam } from './draw-world';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  grav: number;
  drag: number;
}

export class Particles {
  private list: Particle[] = [];

  constructor(private readonly reduce: boolean) {}

  private add(n: number, f: (i: number) => Partial<Particle> & { x: number; y: number }): void {
    const count = this.reduce ? Math.ceil(n / 3) : n;
    for (let i = 0; i < count; i += 1) {
      const p = f(i);
      this.list.push({ vx: 0, vy: 0, life: 0, max: 0.5, color: '#c9b79a', size: 1, grav: 0, drag: 2, ...p });
    }
  }

  spawn(e: FxEvent): void {
    const r = Math.random;
    switch (e.kind) {
      case 'jump':
        this.add(4, (i) => ({ x: e.x + (i - 1.5) * 2, y: e.y - 1, vx: (i - 1.5) * 18, vy: -8 - r() * 10, max: 0.3, color: '#b9a88e' }));
        break;
      case 'land':
        this.add(2 + Math.round(e.power * 6), (i) => ({
          x: e.x,
          y: e.y - 1,
          vx: (i % 2 === 0 ? 1 : -1) * (20 + r() * 40 * (0.4 + e.power)),
          vy: -10 - r() * 18,
          max: 0.35,
          color: i % 3 === 0 ? '#e0d2b6' : '#a8977d',
          grav: 120,
        }));
        break;
      case 'dash':
        this.add(6, () => ({ x: e.x - e.facing * 4, y: e.y + (r() - 0.5) * 12, vx: -e.facing * (40 + r() * 50), vy: (r() - 0.5) * 12, max: 0.25, color: r() > 0.5 ? '#9fe8ff' : '#ffe08a' }));
        break;
      case 'respawn':
      case 'build':
        this.add(8, (i) => {
          const a = (i / 8) * Math.PI * 2;
          return { x: e.x, y: e.y - 6, vx: Math.cos(a) * 40, vy: Math.sin(a) * 30 - 20, max: 0.55, color: i % 2 ? '#ffd27a' : '#fff4c4', drag: 3 };
        });
        break;
      case 'thud':
        this.add(16, (i) => ({
          x: e.x + (r() - 0.5) * 20,
          y: e.y - 2,
          vx: (r() - 0.5) * 160,
          vy: -30 - r() * 70,
          max: 0.7,
          color: i % 3 === 0 ? '#8e8a98' : '#c9b79a',
          size: i % 4 === 0 ? 2 : 1,
          grav: 260,
        }));
        break;
      case 'crack':
        this.add(10, () => ({ x: e.x + (r() - 0.5) * 30, y: e.y, vx: (r() - 0.5) * 60, vy: -20 - r() * 30, max: 0.9, color: '#a2563d', size: 2, grav: 300, drag: 0.5 }));
        break;
      case 'soot':
      case 'pop':
        this.add(10, (i) => ({
          x: e.x + (r() - 0.5) * 8,
          y: e.y - 2,
          vx: (r() - 0.5) * 30,
          vy: -30 - r() * 40,
          max: 0.8,
          color: i % 4 === 0 ? '#ffd27a' : i % 2 ? '#3a3340' : '#5a5260',
          size: i % 4 === 0 ? 1 : 2,
          drag: 1.5,
        }));
        break;
    }
  }

  update(dt: number): void {
    for (const p of this.list) {
      p.life += dt;
      p.vy += p.grav * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy *= p.grav > 0 ? 1 : k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.list = this.list.filter((p) => p.life < p.max);
  }

  draw(ctx: Ctx, cam: Cam): void {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      rect(ctx, p.x - cam.x, p.y - cam.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }
}
