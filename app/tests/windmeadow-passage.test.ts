import { describe, expect, it } from 'vitest';
import { MEADOW_LOOP, HOME_START, layoutSteps } from '../src/rooftop/route';
import { RooftopSession, emptyKeys } from '../src/rooftop/session';
import { PASSAGE, meadowWeight, passageZone } from '../src/components/rooftop/windmeadow-passage';

describe('Windmeadow passage', () => {
  const cx = PASSAGE.x + PASSAGE.width / 2;
  it('anchors the border to the original waterfall bridge', () => {
    const z = layoutSteps({center:HOME_START.ridge.x+HOME_START.ridge.w/2,y:HOME_START.ridge.y},MEADOW_LOOP).filter(x=>x.meadow?.waterfall);
    expect(z).toHaveLength(1);
    expect(z[0]).toMatchObject({x:PASSAGE.x,y:PASSAGE.y,w:PASSAGE.width});
  });
  it('interpolates continuously in world space and is identical on ascent and fall', () => {
    const ys = Array.from({length:151}, (_,i)=>PASSAGE.y+74-i);
    const up = ys.map(y=>meadowWeight(cx,y));
    const down = [...ys].reverse().map(y=>meadowWeight(cx,y));
    expect(up).toEqual(down.reverse());
    expect(up[0]).toBe(0); expect(up.at(-1)).toBe(1);
    expect(up.every((a,i)=>!i || (a>=up[i-1]! && a-up[i-1]!<.023))).toBe(true);
    expect(passageZone(cx,PASSAGE.y+50)).toBe('works');
    expect(passageZone(cx,PASSAGE.y)).toBe('passage');
    expect(passageZone(cx,PASSAGE.y-66)).toBe('meadow');
  });
  it('can move up and back down across the boundary within one real run session', () => {
    const s = new RooftopSession('windmeadow');
    const seen:string[] = [];
    let hi=0;
    for (let i=0;i<60*22;i++) {
      s.update(1/60,emptyKeys());
      hi=Math.min(hi,s.body.y);
      const zone=passageZone(s.body.x,s.body.y);
      if(seen.at(-1)!==zone)seen.push(zone);
      if(zone==='meadow')break;
    }
    expect(seen).toEqual(['works','passage','meadow']);
    expect(hi).toBeLessThan(PASSAGE.y);
    s.takeOver();
    const fresh = s.world.platforms.map(({x,y,w,order})=>[x,y,w,order]);
    // Observe a real gravity fall next to the bridge without teleporting/restarting the camera.
    const side = Math.max(...s.world.platforms.map(p=>p.x+p.w))+28;
    Object.assign(s.body,{x:side,vx:0,y:PASSAGE.y-90,vy:10,grounded:false,support:null});
    const back:string[]=[];
    for(let i=0;i<60;i++){
      const zone=passageZone(s.body.x,s.body.y); if(back.at(-1)!==zone) back.push(zone);
      if(zone==='works')break;
      s.update(1/60,emptyKeys());
    }
    expect(back).toEqual(['meadow','passage','works']);
    expect(s.world.platforms.slice(0,fresh.length).map(({x,y,w,order})=>[x,y,w,order])).toEqual(fresh);
  });
});

