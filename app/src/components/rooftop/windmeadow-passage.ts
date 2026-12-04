import { HOME_START, MEADOW_LOOP, layoutSteps, type World } from '../../rooftop/route';
import { VIEW_H, VIEW_W } from '../../rooftop/session';
import { drawLanaParallax, drawLanaSky } from './lana-landscape';
import { drawMeadowFlanks } from './meadow-terrain';
import { drawParallax, drawSky, stroke, type Cam } from './rain-industrial';
import { hash, rect, type Ctx } from './pixel';

const start = { center: HOME_START.ridge.x + HOME_START.ridge.w / 2, y: HOME_START.ridge.y };
const firstBridge = layoutSteps(start, MEADOW_LOOP).find(p => p.meadow?.waterfall);
if (!firstBridge) throw new Error('Windmeadow overflow bridge missing');
export const PASSAGE = { x: firstBridge.x, y: firstBridge.y, width: firstBridge.w, band: 38 } as const;

function boundary(x: number): number {
  const distance = Math.abs(x - PASSAGE.x - PASSAGE.width / 2);
  return PASSAGE.y - 5 - Math.min(21, distance * .16) + Math.sin(x * .052) * 4;
}

/** Sampling world coordinates makes this reversible: no timers, triggers or camera resets. */
export function meadowWeight(x: number, y: number): number {
  const p = Math.max(0, Math.min(1, (.5 + (boundary(x) - y) / (2 * PASSAGE.band))));
  return p * p * (3 - 2 * p);
}

export function passageZone(x: number, y: number): 'works' | 'passage' | 'meadow' {
  const k = meadowWeight(x,y);
  return k < .07 ? 'works' : k > .93 ? 'meadow' : 'passage';
}

function spillway(c: Ctx, cam: Cam, time: number, reduce: boolean): void {
  // Shared silhouette behind the existing collision/bridge deck. No false walkable tops.
  const x = Math.round(PASSAGE.x - cam.x), y = Math.round(PASSAGE.y - cam.y);
  const w = PASSAGE.width;
  if (y < -105 || y > VIEW_H + 65 || x + w < -22 || x > VIEW_W + 22) return;
  for (const side of [-1,1]) {
    const u = side < 0 ? x - 9 : x + w + 4;
    rect(c,u,y-29,6,64,'#263c43');
    rect(c,u+1,y-27,2,60,'#4b5a50');
    for (let j=-25;j<=30;j+=8) rect(c,u+1,y+j,1,1,'#77745a');
    stroke(c,u+2,y+26,u+side*12,y+46,'#394b4b',2);
    for(let j=0;j<13;j++){
      const sy=y-20+Math.floor(hash(j*46+side)*56);
      const dx=Math.floor(hash(j*18+side)*5);
      rect(c,u+dx,sy,2,1,j%3===0?'#82906a':'#5b6e58');
    }
  }
  // Broken support, anchored to the sides; the center remains open to see the next jump.
  stroke(c,x-8,y+19,x+15,y+30,'#35484a',2);
  stroke(c,x+w+7,y+18,x+w-10,y+32,'#364a48',2);
  for(let j=0;j<29;j++){
    const sx=x-11+hash(j*19+22)*(w+22);
    const drift=reduce?0:Math.sin(time*.8+j)*3;
    const sy=y+13+hash(j*11+7)*35;
    rect(c,sx+drift,sy,j%5===0?5:2,1,j%3===0?'#a0b6ab45':'#759d9c44');
  }
}

export function drawWindmeadowPassage(c: Ctx, buffer: Ctx, world: World, cam: Cam, t: number, reduce: boolean): void {
  const top = cam.y, bottom = top + VIEW_H;
  const pureMeadow = bottom <= PASSAGE.y - 70;
  const pureWorks = top >= PASSAGE.y + 50;
  if (!pureMeadow) {
    drawSky(c);
    drawParallax(c, cam, t, reduce);
    // Tuck the factory silhouettes further away; leave highlights for the treads and fish.
    rect(c,0,0,VIEW_W,VIEW_H,'#14272b38');
  }
  if (pureMeadow) {
    drawLanaSky(c);
    drawLanaParallax(c,cam,t,reduce);
    drawMeadowFlanks(c,cam);
  } else if (!pureWorks) {
    buffer.clearRect(0,0,VIEW_W,VIEW_H);
    drawLanaSky(buffer);
    drawLanaParallax(buffer,cam,t,reduce);
    drawMeadowFlanks(buffer,cam);
    // Mask the scenery ONLY. Collision treads, character and camera are drawn once, after this pass.
    buffer.save();
    buffer.globalCompositeOperation='destination-in';
    for(let sx=0;sx<VIEW_W;sx+=4){
      const y=boundary(cam.x+sx+2)-cam.y;
      const g=buffer.createLinearGradient(0,y-PASSAGE.band,0,y+PASSAGE.band);
      g.addColorStop(0,'#fff'); g.addColorStop(.25,'#ffffffd7'); g.addColorStop(.5,'#ffffff80');
      g.addColorStop(.75,'#ffffff28'); g.addColorStop(1,'#ffffff00');
      const w = Math.min(4,VIEW_W-sx);
      buffer.save();
      buffer.beginPath(); buffer.rect(sx,0,w,VIEW_H); buffer.clip();
      buffer.fillStyle=g; buffer.fillRect(sx,0,w,VIEW_H);
      buffer.restore();
    }
    buffer.restore();
    c.drawImage(buffer.canvas,0,0);
  }
  if (world.platforms.some(p=>p.y===PASSAGE.y&&p.x===PASSAGE.x&&p.meadow?.waterfall)) spillway(c,cam,t,reduce);
}

