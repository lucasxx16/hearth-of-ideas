import type { HearthAction } from './HearthActionHook';

export const FISH_APPS=['pi','claude-code','opencode-cli','codex-cli','codex-desktop','cursor','kiro','dsh','pytorch','deeplurk','other'] as const;
export type FishApp=typeof FISH_APPS[number];
export type FishPhase='idle'|'leaving'|'busy'|'done';
export const FISH_LABEL:Record<FishApp,string>={pi:'Pi','claude-code':'Claude Code','opencode-cli':'OpenCode CLI','codex-cli':'Codex CLI','codex-desktop':'Codex Desktop',cursor:'Cursor',kiro:'Kiro',dsh:'DSH',pytorch:'PyTorch',deeplurk:'Deeplurk',other:'Hearth'};
export const FISH_HUE:Record<FishApp,string>={pi:'#f7ae49','claude-code':'#ffa674','opencode-cli':'#8dbdff','codex-cli':'#6bdcd0','codex-desktop':'#8abaee',cursor:'#79e2aa',kiro:'#bd97f9',dsh:'#f58bb8',pytorch:'#ff7d73',deeplurk:'#71bfea',other:'#ffce84'};
const LOCAL=new Set(['ollama','llama.cpp','llama-cpp','llamacpp','koboldcpp','lm-studio','lmstudio','grok']);
export function fishApp(value?:string|null):FishApp|null{
 const key=value?.trim().toLowerCase()??'';
 if(LOCAL.has(key))return null;
 return FISH_APPS.find(x=>x===key)??'other';
}
export type FishConnection={app:FishApp;phase:FishPhase;cue?:string};
export type FishTile={app:FishApp;phase:FishPhase|'waiting';cue?:string;issueIds:string[];x:number;y:number;tier?:number;rect:{x:number;y:number;w:number;h:number}};
const rank=(app:FishApp)=>FISH_APPS.indexOf(app);
export function fishLayout(connections:readonly FishConnection[],actions:readonly HearthAction[],parked:readonly string[]):FishTile[]{
 const hidden=new Set(parked), grouped=new Map<FishApp,string[]>();
 for(const item of actions){
  const app=fishApp(item.app);
  if(app===null||hidden.has(item.id))continue;
  const ids=grouped.get(app)??[];
  if(!ids.includes(item.id))ids.push(item.id);
  grouped.set(app,ids);
 }
 const sort=([a]:[FishApp,unknown],[b]:[FishApp,unknown])=>rank(a)-rank(b);
 const waiting=[...grouped.entries()].sort(sort).map(([app,issueIds],tier):FishTile=>{
  const row=tier%4,col=Math.floor(tier/4);
  const bx=790+col*255+(row%2?23:0),by=726-row*57;
  // The first mark uses the old anchor and box. Other marks fan out from the stack.
  const mx=794+col*240+(row===0?0:row===1?-110:row===2?88:-198);
  const my=478-(row%2)*108-Math.floor(row/2)*26;
  return {app,phase:'waiting',issueIds,tier,x:bx,y:by,rect:{x:mx,y:my,w:80,h:111}};
 });
 const map=new Map(connections.map(c=>[c.app,c]));
 // Preserve an idle fish for an actually connected backend while others wait.
 const idle=[...map.entries()].sort(sort).filter(([app])=>!grouped.has(app)).map(([app,c],i):FishTile=>{
  const x=505+i*133,y=868;return {...c,issueIds:[],x,y,rect:{x:x-52,y:y-156,w:104,h:150}};
 });
 return [...waiting,...idle];
}
export const launchableFish=(app:FishApp)=>app==='pi'||app==='dsh'||app==='claude-code';
export const fishBindingKey='hearth.v1.fishBindings';
export function loadFishBindings():FishApp[]{
 try{const values:unknown=JSON.parse(localStorage.getItem(fishBindingKey)??'[]');
 return Array.isArray(values)?FISH_APPS.filter(app=>launchableFish(app)&&values.includes(app)):[];}catch{return [];}
}
export function bindFish(app:FishApp,on:boolean){
 if(!launchableFish(app))return;
 const next=new Set(loadFishBindings());if(on)next.add(app);else next.delete(app);
 try{localStorage.setItem(fishBindingKey,JSON.stringify([...next]));}catch{/* optional persistence */}
}