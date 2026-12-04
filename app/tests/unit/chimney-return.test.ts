import { describe, expect, it } from 'vitest';
import { FISH_IDLE_ANCHOR } from '../../src/assets/layout';
import { bindingFor } from '../../src/assets/state-bindings';
import { RETURN_MS } from '../../src/engine/characters/scripts';
import {
  FISH_HALF,
  POT_CONTACT,
  RETURN_PIVOT,
  finalFrame,
  returnFrame,
  returnOutcome,
  type ReturnOutcome,
} from '../../src/components/scene/chimney-return';

const OUTCOMES: ReturnOutcome[] = ['manuscript', 'empty', 'interrupted'];
const norm = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

describe('主厅烟囱返场时间轴（Requirement 5.5、5.6）', () => {
  it('Flip：开头房间倒置，结尾回正、无缩放无震屏，小肥鱼停在待机位', () => {
    for (const o of OUTCOMES) {
      const start = returnFrame(0, 'flip', o);
      expect(start.camera.rotateDeg).toBe(180);
      expect(start.blackout).toBe(1);
      const end = returnFrame(RETURN_MS - 1, 'flip', o);
      expect(end.camera).toEqual({ rotateDeg: 0, scale: 1, shakeX: 0, shakeY: 0 });
      expect(end.backdrop).toBe(false);
      const fish = end.fish[0]!;
      expect(fish.cx).toBeCloseTo(FISH_IDLE_ANCHOR.x, 5);
      expect(fish.cy + FISH_HALF).toBeCloseTo(FISH_IDLE_ANCHOR.y, 5);
      expect(fish.frame).toEqual(finalFrame(o));
    }
  });

  it('铁锅先着地：着地那一刻她头朝下、锅顶在炉前地板上，并且震屏、出"铛"', () => {
    const f = returnFrame(521, 'flip', 'manuscript');
    const fish = f.fish[0]!;
    expect(Math.abs(norm(fish.rotDeg - 180))).toBeLessThan(10);
    expect(fish.pivot).toBe('pot');
    // 身体中心在翻转轴上，头朝下时锅顶正好落在着地点
    expect(fish.cx).toBe(RETURN_PIVOT.x);
    expect(fish.cy + FISH_HALF).toBeCloseTo(POT_CONTACT.y, 5);
    expect(f.clang).not.toBeNull();
    expect(Math.abs(f.camera.shakeX) + Math.abs(f.camera.shakeY)).toBeGreaterThan(0);
    // 着地之前不出声、不震
    const before = returnFrame(500, 'flip', 'manuscript');
    expect(before.clang).toBeNull();
    expect(before.camera.shakeX).toBe(0);
  });

  it('扶锅站直：她在房间里转 +180°、镜头转 −180°，屏幕上她始终接近直立（倾斜不超过 25°）', () => {
    let maxTilt = 0;
    let sawSideways = false;
    for (let ms = 520; ms <= 2600; ms += 10) {
      const f = returnFrame(ms, 'flip', 'empty');
      const fish = f.fish[0]!;
      const screen = norm(f.camera.rotateDeg + fish.rotDeg);
      maxTilt = Math.max(maxTilt, Math.abs(screen));
      if (Math.abs(norm(f.camera.rotateDeg - 90)) < 5) sawSideways = true;
    }
    expect(sawSideways).toBe(true); // 房间确实转过了 90°
    expect(maxTilt).toBeLessThan(25);
  });

  it('Calm（减弱动态效果 / 专注）：全程不旋转、不缩放、不震屏，没有速度线和夜空底', () => {
    for (const o of OUTCOMES) {
      for (let ms = 0; ms <= RETURN_MS; ms += 20) {
        const f = returnFrame(ms, 'calm', o);
        expect(f.camera).toEqual({ rotateDeg: 0, scale: 1, shakeX: 0, shakeY: 0 });
        expect(f.speedLines).toBe(0);
        expect(f.backdrop).toBe(false);
        for (const p of f.fish) expect(p.sx === 1 && p.sy === 1).toBe(true);
      }
      // 同样的节拍：着地时头朝下，之后站直
      expect(returnFrame(900, 'calm', o).fish[0]?.rotDeg).toBe(180);
      expect(returnFrame(2000, 'calm', o).fish[0]?.rotDeg).toBe(0);
    }
  });

  it('结尾那一帧与下一步的绑定一致，衔接不跳帧；中断返程一直顶着星星', () => {
    expect(finalFrame('manuscript')).toEqual({ sheet: 'fall_roll', cell: bindingFor('fish.back_manuscript').cells?.[0] });
    expect(finalFrame('empty')).toEqual({ sheet: 'tap_peace', cell: bindingFor('fish.searched_empty').cells?.[0] });
    expect(finalFrame('interrupted')).toEqual({ sheet: 'tap_peace', cell: bindingFor('fish.back_empty_handed').cells?.[0] });
    expect(bindingFor('fish.back_empty_handed').sourceId).toBe('src.fish.tap_peace');
    expect(returnFrame(1500, 'flip', 'interrupted').stars).toBe(true);
    expect(returnFrame(1500, 'flip', 'manuscript').stars).toBe(false);
    expect(returnOutcome('research.completed', 'normal')).toBe('manuscript');
    expect(returnOutcome('research.empty', 'normal')).toBe('empty');
    expect(returnOutcome('research.unknown', 'normal')).toBe('empty');
    expect(returnOutcome('research.blocked', 'interrupted')).toBe('interrupted');
  });
});
