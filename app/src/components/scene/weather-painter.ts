import {WEATHER_STATES,type Weather} from '../../desktop/weather-preference';
export type Weights=Record<Weather,number>;
export const weatherWeight=(m:Weather):Weights=>Object.fromEntries(WEATHER_STATES.map(k=>[k,k===m?1:0])) as Weights;
export const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const fract=(x:number)=>x-Math.floor(x);
const ease=(u:number)=>{const x=clamp(u);return x*x*(3-2*x);};
export const weatherPulse=(t:number)=>t<.95?0:ease((t-.95)/.15)*(1-ease((t-1.1)/.53))*.72;
export const weatherMix=(from:Weights,target:Weather,elapsed:number):Weights=>{
 const p=ease(elapsed/2150);
 return Object.fromEntries(WEATHER_STATES.map(k=>[k,from[k]*(1-p)+(k===target?p:0)])) as Weights;
};
export function preparePlates(images:Record<Weather,CanvasImageSource>){
const clean=document.createElement("canvas");clean.width=1280;clean.height=720;
    const g=clean.getContext("2d")!;g.scale(2,2);g.drawImage(images.storm,0,0,640,360);
    const patch=document.createElement("canvas");patch.width=1280;patch.height=720;
    const p=patch.getContext("2d")!;p.scale(2,2);
    p.drawImage(images.storm,-23,0,640,360);
    p.globalCompositeOperation="destination-in";
    p.save();p.translate(124.5,74.5);p.scale(13.5,15);
    const halo=p.createRadialGradient(0,0,.58,0,0,1);
    halo.addColorStop(0,"#fff");halo.addColorStop(1,"#fff0");
    p.fillStyle=halo;p.fillRect(-1,-1,2,2);p.restore();
    g.drawImage(patch,0,0,640,360);
    const bolt=document.createElement("canvas");bolt.width=1280;bolt.height=720;
    const bg=bolt.getContext("2d")!;bg.scale(2,2);bg.drawImage(images.storm,0,0,640,360);
    bg.globalCompositeOperation="destination-in";bg.save();bg.translate(124.5,74.5);bg.scale(15,17);
    const mask=bg.createRadialGradient(0,0,.73,0,0,1);mask.addColorStop(0,"#fff");mask.addColorStop(1,"#fff0");
    bg.fillStyle=mask;bg.fillRect(-1,-1,2,2);bg.restore();
    return { ...images, storm:clean, bolt };
}
export type Plates=ReturnType<typeof preparePlates>;
export function createWeatherPainter(ctx:CanvasRenderingContext2D,plates:Plates){
function disk(x:number,y:number,rx:number,ry:number,color:string,strength:number) {
    ctx.save(); ctx.translate(x,y); ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color+strength+")");g.addColorStop(.45,color+(strength*.42)+")");g.addColorStop(1,color+"0)");
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function panes() {
    const p = new Path2D("M73 140 L73 87 C73 55 91 35 115 33 C143 33 163 43 171 67 L175 133 L162 136 L156 151 L137 153 L132 147 L117 150 L105 143 L92 134 L82 137 Z");
    const m=new Path2D("M100 31 L105 31 L108 151 L103 151 Z M124 30 L129 30 L133 152 L128 152 Z M153 36 L157 36 L161 150 L156 150 Z M70 61 L171 59 L173 63 L71 66 Z M69 94 L175 91 L176 95 L69 99 Z M72 124 L174 120 L176 124 L72 129 Z");
    ctx.clip(p);
    const clean=new Path2D();clean.rect(64,25,119,140);clean.addPath(m);ctx.clip(clean,"evenodd");
  }
  function glass(t:number,rain:number,snow:number,lit:number) {
    ctx.save(); panes();
    if (lit > .001) disk(132,61,51,70,"rgba(167,197,255,",lit);
    for(let i=0;i<58 && rain>.005;++i) {
      const x=70+fract(i*.61803 - t*(.13+(i%4)*.019))*111, y=27+fract(i*.3891+t*(.75+(i%9)*.036))*133;
      const len=2+(i%7)*.78;
      ctx.strokeStyle="rgba(164,202,247,"+(rain*(.21+(i%6)*.031))+")";
      ctx.lineWidth=i%6===0?1:0.55;ctx.beginPath();ctx.moveTo(x+len*.34,y-len);ctx.lineTo(x,y);ctx.stroke();
    }
    for(let i=0;i<35 && snow>.005;++i) {
      const y=26+fract(i*.377+t*(.065+(i%7)*.013))*134;
      const x=69+fract(i*.618033+t*.052+Math.sin(t*1.4+i)*.025)*111;
      const size=i%9===0?2:1;
      ctx.fillStyle="rgba(219,238,255,"+(snow*(.54+(i%7)*.06))+")";
      ctx.fillRect(Math.floor(x),Math.floor(y),size,size);
    }
    ctx.restore();
  }
 return (t:number,weights:Weights,strike=0)=>{
   ctx.setTransform(ctx.canvas.width/640,0,0,ctx.canvas.height/360,0,0);
   let sum=0;
   for(const m of WEATHER_STATES){
    if(weights[m]<=0)continue;
    sum+=weights[m];ctx.globalAlpha=weights[m]/sum;ctx.drawImage(plates[m],0,0,640,360);
   }
   ctx.globalAlpha=1;
   if(weights.storm>0&&strike>0) {
    ctx.save();panes();ctx.globalAlpha=weights.storm*Math.min(1,strike*1.5);ctx.drawImage(plates.bolt,0,0,640,360);ctx.restore();
   }
   glass(t,weights.rain*.65+weights.storm*.98,weights.snow,strike*weights.storm*.49);
   ctx.globalCompositeOperation="screen";
   disk(131,108,84,82,"rgba(115,150,231,",strike*weights.storm*.12);
   disk(213,242,138,65,"rgba(92,116,180,",strike*weights.storm*.14);
   ctx.globalCompositeOperation="source-over";
 };
}
