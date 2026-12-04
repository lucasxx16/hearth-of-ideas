// 像素绘制小工具：整数坐标填充、像素圆、自动描边。只在浏览器端使用（Canvas 2D）。

export type Ctx = CanvasRenderingContext2D;

export function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function dot(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** 实心像素圆（中心可为半像素）。 */
export function disc(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  const r2 = r * r + r * 0.6;
  const x0 = Math.floor(cx - r - 1);
  const x1 = Math.ceil(cx + r + 1);
  const y0 = Math.floor(cy - r - 1);
  const y1 = Math.ceil(cy + r + 1);
  for (let y = y0; y <= y1; y += 1) {
    let run = -1;
    for (let x = x0; x <= x1 + 1; x += 1) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const inside = x <= x1 && dx * dx + dy * dy <= r2;
      if (inside && run < 0) run = x;
      if (!inside && run >= 0) {
        ctx.fillRect(run, y, x - run, 1);
        run = -1;
      }
    }
  }
}

/** 2 px 宽的像素线段（腿、胳膊）。 */
export function thickLine(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string | ((y: number) => string)): void {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    ctx.fillStyle = typeof color === 'string' ? color : color(y);
    ctx.fillRect(x, y, 2, 1);
  }
}

function ring(d: Uint8ClampedArray, solid: Uint8Array, w: number, h: number, color: [number, number, number], alpha: number): void {
  const add: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (solid[i]) continue;
      const n =
        (x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
      if (n) add.push(i);
    }
  }
  for (const i of add) {
    d[i * 4] = color[0];
    d[i * 4 + 1] = color[1];
    d[i * 4 + 2] = color[2];
    d[i * 4 + 3] = alpha;
    solid[i] = 1;
  }
}

/**
 * 给画布上的不透明像素外圈描 1 px 的深色边（四邻域），可选再加一圈半透明浅色光边：
 * 夜空本身很深，只有深色描边时小人的轮廓会融进背景。
 */
export function outline(ctx: Ctx, w: number, h: number, color: [number, number, number], glow?: { color: [number, number, number]; alpha: number }): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) solid[i] = (d[i * 4 + 3] as number) > 40 ? 1 : 0;
  ring(d, solid, w, h, color, 255);
  if (glow) ring(d, solid, w, h, glow.color, glow.alpha);
  ctx.putImageData(img, 0, 0);
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 简单的确定性伪随机（装饰用，保证每次绘制同一位置的窗户、星星不闪变）。 */
export function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
