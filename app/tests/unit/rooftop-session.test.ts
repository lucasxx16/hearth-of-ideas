import { describe, expect, it } from 'vitest';
import { newBody } from '../../src/rooftop/physics';
import { FALL_DEPTH } from '../../src/rooftop/route';
import { PLAYER_IDLE_HANDBACK_S, RooftopSession, emptyKeys, type KeyState, type SessionPhase } from '../../src/rooftop/session';

const FRAME = 1 / 60;

function run(s: RooftopSession, seconds: number, keys: (t: number) => KeyState = () => emptyKeys()): SessionPhase[] {
  const phases: SessionPhase[] = [];
  for (let t = 0; t < seconds; t += FRAME) {
    s.update(FRAME, keys(t));
    if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
    s.events.length = 0;
  }
  return phases;
}

describe('屋顶会话（Requirements 2、5.3、6.1）', () => {
  it('从自家烟囱口冒出来、落地后自己跑；半分钟里不失手', () => {
    const s = new RooftopSession();
    expect(s.phase).toBe('spawn');
    expect(s.look().clipY).not.toBeNull();
    let respawns = 0;
    for (let t = 0; t < 30; t += FRAME) {
      s.update(FRAME, emptyKeys());
      respawns += s.events.filter((e) => e.kind === 'respawn').length;
      s.events.length = 0;
    }
    expect(s.phase).toBe('run');
    expect(s.control).toBe('auto');
    expect(respawns).toBe(0);
    expect(s.body.y).toBeLessThan(-1000);
    expect(s.cam.y).toBeLessThan(-1000);
    expect(Math.abs(s.body.x)).toBeLessThan(300);
    expect(s.world.platforms.length).toBeLessThan(25);
  });

  it('recovers from a thorn against the last safe perch without ending research', () => {
    const s = new RooftopSession();
    run(s, 0.85);
    s.takeOver();
    for (let i = 0; i < 120 && s.body.ground === null; i++) s.update(FRAME, emptyKeys());
    const perch = s.world.byId(s.body.ground);
    expect(perch).toBeDefined();
    const hazard = s.world.platforms.find((p) => p.trap)!;
    const trap = hazard.trap!;
    Object.assign(s.body, newBody(hazard.x + trap.x + trap.width / 2, hazard.y - 10, null));
    s.body.vy = 345;
    s.update(FRAME, emptyKeys());
    expect(s.events.some((e) => e.kind === 'respawn')).toBe(true);
    expect(s.body.ground).toBe(perch?.id);
    expect(s.returnKind).toBeNull();
    expect(s.phase).toBe('run');
    s.beginHoming('normal');
    run(s, 12);
    expect(s.done).toBe(true);
  });

  it('正常返程：任何时刻收到结束事件，都会接上回家路线、钻进自家烟囱并回调', () => {
    for (const at of [0.2, 1.3, 2.9, 4.4, 5.6, 7.1, 8.3, 9.7, 11.2, 12.6, 14.9]) {
      const s = new RooftopSession();
      let arrived = 0;
      s.onArrived = () => {
        arrived += 1;
      };
      run(s, at);
      s.beginHoming('normal');
      s.beginHoming('normal'); // 重复调用忽略
      const phases = run(s, 14);
      expect(arrived, `t=${at}`).toBe(1);
      expect(phases).toEqual(expect.arrayContaining(['splice', 'run_home', 'dive', 'iris', 'done']));
      expect(s.goal?.kind).toBe('home_chimney');
      expect(s.look().rot).toBeCloseTo(Math.PI, 1); // 倒栽葱钻进去
    }
  });

  it('中断返程：🗿 出现、停半拍、砸下，她脚下一空，直接掉进正下方的自家烟囱', () => {
    const s = new RooftopSession();
    let arrived = 0;
    s.onArrived = () => {
      arrived += 1;
    };
    run(s, 6.2);
    s.beginHoming('interrupted');
    const stages: string[] = [];
    let thudAt = -1;
    let crackAt = -1;
    let standY = 0;
    for (let t = 0; t < 10; t += FRAME) {
      s.update(FRAME, emptyKeys());
      if (s.moai && stages[stages.length - 1] !== s.moai.stage) stages.push(s.moai.stage);
      for (const e of s.events) {
        if (e.kind === 'thud') thudAt = s.t;
        if (e.kind === 'crack') {
          crackAt = s.t;
          standY = e.y;
        }
      }
      s.events.length = 0;
    }
    expect(stages).toEqual(['appear', 'talk', 'pause', 'slam', 'sit']);
    expect(thudAt).toBeGreaterThan(0);
    expect(crackAt - thudAt).toBeGreaterThan(0.3);
    expect(arrived).toBe(1);
    expect(s.goal?.y).toBeCloseTo(standY + FALL_DEPTH, 0);
    expect(s.world.homeBelow).not.toBeNull();
    expect(Math.cos(s.look().rot)).toBeLessThan(-0.95);
  });

  it('接手：按键就交给玩家；乱跑掉下去会在最近站过的平台复位；4 秒不按键交还', () => {
    const s = new RooftopSession();
    run(s, 2);
    const keys = (t: number): KeyState => ({ ...emptyKeys(), right: t < 6, anyPress: t < FRAME });
    let respawns = 0;
    for (let t = 0; t < 6; t += FRAME) {
      s.update(FRAME, keys(t));
      respawns += s.events.filter((e) => e.kind === 'respawn').length;
      s.events.length = 0;
    }
    expect(s.control).toBe('player');
    expect(respawns).toBeGreaterThan(0); // 只按右、不跳，一定会掉下去
    run(s, PLAYER_IDLE_HANDBACK_S + 0.2);
    expect(s.control).toBe('auto');
  });

  it('玩家在空中乱按时收到结束事件：最多等 2.5 秒就由她自己落地回家', () => {
    const s = new RooftopSession();
    run(s, 3);
    let arrived = 0;
    s.onArrived = () => {
      arrived += 1;
    };
    // 玩家起跳后一直按左
    const keys = (t: number): KeyState => ({ ...emptyKeys(), left: true, jump: t < 0.3, jumpPresses: t < FRAME ? 1 : 0, anyPress: t < FRAME });
    s.update(FRAME, keys(0));
    s.beginHoming('normal');
    for (let t = FRAME; t < 16; t += FRAME) {
      s.update(FRAME, keys(t));
      s.events.length = 0;
    }
    expect(arrived).toBe(1);
  });

  it('确定性：同样的输入得到同样的轨迹', () => {
    const a = new RooftopSession();
    const b = new RooftopSession();
    const keys = (t: number): KeyState => ({
      ...emptyKeys(),
      right: t > 1 && t < 4,
      jump: t > 2 && t < 2.2,
      jumpPresses: Math.abs(t - 2) < FRAME / 2 ? 1 : 0,
      dashPresses: Math.abs(t - 2.3) < FRAME / 2 ? 1 : 0,
      anyPress: Math.abs(t - 1.02) < FRAME / 2,
    });
    run(a, 9, keys);
    run(b, 9, keys);
    expect(a.body).toEqual(b.body);
    expect(a.cam).toEqual(b.cam);
  });
});
