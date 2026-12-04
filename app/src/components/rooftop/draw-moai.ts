// 🗿：自己画的像素石像（不使用任何平台的 emoji 图片）。比小肥鱼高一头，砸下来才有分量。原点在底边中点。
import { dot, hexToRgb, outline, rect, type Ctx } from './pixel';

export const MOAI_SPRITE = { w: 30, h: 46, ox: 15, oy: 42 } as const;

const S = {
  base: '#8e8a98',
  hi: '#bab6c4',
  shade: '#67636f',
  dark: '#37333f',
  moss: '#6f8c50',
  mossHi: '#93b06a',
  outline: '#1b1626',
};

export function paintMoai(off: Ctx, squint: boolean): void {
  const { w, h, ox, oy } = MOAI_SPRITE;
  off.clearRect(0, 0, w, h);
  const X = (x: number) => ox + x;
  const Y = (y: number) => oy + y;
  // 头身：上窄下宽的长石块
  for (let r = 0; r < 36; r += 1) {
    const y = -36 + r;
    const half = r < 4 ? 7 : r < 28 ? 8 : 10;
    rect(off, X(-half), Y(y), half * 2, 1, S.base);
    dot(off, X(-half), Y(y), S.hi);
    rect(off, X(half - 3), Y(y), 3, 1, S.shade);
    if ((r * 7) % 11 === 0) dot(off, X(-half + 3 + (r % 5)), Y(y), S.shade);
  }
  // 平头顶的青苔
  rect(off, X(-6), Y(-36), 11, 1, S.moss);
  dot(off, X(-3), Y(-37), S.mossHi);
  dot(off, X(1), Y(-37), S.moss);
  dot(off, X(4), Y(-35), S.moss);
  // 眉骨
  rect(off, X(-8), Y(-27), 16, 1, S.hi);
  rect(off, X(-8), Y(-26), 16, 1, S.shade);
  // 眼窝：半闭着的不耐烦
  if (squint) {
    rect(off, X(-7), Y(-23), 4, 1, S.dark);
    rect(off, X(3), Y(-23), 4, 1, S.dark);
  } else {
    rect(off, X(-7), Y(-25), 4, 3, S.dark);
    rect(off, X(3), Y(-25), 4, 3, S.dark);
  }
  // 长鼻子
  rect(off, X(-1), Y(-25), 3, 11, S.hi);
  rect(off, X(2), Y(-20), 1, 6, S.shade);
  rect(off, X(-3), Y(-14), 6, 1, S.shade);
  dot(off, X(-3), Y(-13), S.dark);
  dot(off, X(2), Y(-13), S.dark);
  // 抿着的嘴
  rect(off, X(-4), Y(-9), 8, 1, S.dark);
  rect(off, X(-3), Y(-8), 6, 1, S.shade);
  // 长耳朵
  rect(off, X(-10), Y(-25), 2, 13, S.shade);
  rect(off, X(8), Y(-25), 2, 13, S.dark);
  // 下巴与底座
  rect(off, X(-10), Y(-3), 20, 3, S.shade);
  rect(off, X(-10), Y(-3), 20, 1, S.base);
  outline(off, w, h, hexToRgb(S.outline), { color: [220, 214, 236], alpha: 60 });
}

export function blitMoai(ctx: Ctx, off: HTMLCanvasElement, x: number, y: number, scale: number, alpha: number): void {
  const { w, h, ox, oy } = MOAI_SPRITE;
  if (scale <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  ctx.drawImage(off, -ox, -oy, w, h);
  ctx.restore();
}
