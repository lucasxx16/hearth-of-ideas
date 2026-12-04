import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {H3Wardrobe} from './HearthH3Motion';
import {FISH_HUE,FISH_LABEL,type FishTile} from './fish-connections';
import './FishConnections.css';

const art='/assets/characters/small-fish/connections/';
const mark='/assets/characters/small-fish/attention-v2/mark.webp';
const EYES:Record<string,number>={pi:.163,'claude-code':.155,'codex-cli':.152,pytorch:.156,default:.158,kiro:.156,dsh:.157,cursor:.157,deeplurk:.157,'depart-cel-2':.154,'depart-cel-4':.154,flat:.172,mid:.124};
const poseOf=(fish:FishTile)=>fish.app==='opencode-cli'&&fish.phase!=='waiting'?'default':fish.phase==='waiting'?fish.tier===0?'flat':'mid':fish.app==='codex-desktop'?'codex-cli':fish.app==='other'?'default':fish.app;
const widthOf=(pose:string)=>32/(EYES[pose]??EYES.default);
export function FishConnections({tiles,legacy}:{tiles:readonly FishTile[];legacy:boolean}){
 const seen=useRef(new Set<string>());
 const [wardrobes,setWardrobes]=useState<ReadonlySet<string>>(()=>new Set());
 useEffect(()=>{
  const idle=new Set<string>(tiles.filter(f=>f.phase==='idle').map(f=>f.app));
  const added=[...idle].filter(app=>!seen.current.has(app));
  added.forEach(app=>seen.current.add(app));
  setWardrobes(previous=>{
   const retired=[...previous].filter(app=>!idle.has(app));
   if(!added.length&&!retired.length)return previous;
   return new Set([...previous].filter(app=>idle.has(app)).concat(added));
  });
 },[tiles]);

 return <div className="hearth-fish-cast" aria-hidden="true" data-fish-cast>
  {tiles.map(f=>{
   if(f.phase==='busy'||f.phase==='waiting'&&legacy)return null;
   const pose=poseOf(f), departing=f.phase==='leaving';
   return <div key={f.app} data-backend-fish={f.app} data-fish-phase={f.phase} data-fish-tier={f.tier}
    className="hearth-fish-member" style={{'--fish-hue':FISH_HUE[f.app]} as CSSProperties}>
    <div key={f.cue??f.phase} className="hearth-fish-spot" style={{left:f.x,top:f.y,zIndex:(f.tier??0)+1}}>
     <div className="hearth-fish-pose" style={{width:widthOf(departing&&f.app==='pi'?'depart-cel-2':pose)}}>
      <img src={art+(departing&&f.app==='pi'?'depart-cel-2':pose)+'.webp'} alt="" draggable={false}/>
      {departing&&f.app==='pi'&&<img className="hearth-fish-depart-2" src={art+'depart-cel-4.webp'} alt="" draggable={false}/>}
      {f.phase==='idle'&&wardrobes.has(f.app)&&<H3Wardrobe app={f.app} width={widthOf(pose)}/>}
      {f.phase==='done'&&<span className="hearth-fish-success">✦</span>}
     </div>
    </div>
    {f.phase==='waiting'&&<div className="hearth-fish-source-mark" data-fish-source-mark={f.app}
     style={{left:f.rect.x,top:f.rect.y,width:f.rect.w,height:f.rect.h}}>
     <img src={mark} alt=""/><i style={{maskImage:'url('+mark+')'}}/>
    </div>}
   </div>;
  })}
 </div>;
}
export function fishRouteLabel(tile:FishTile,zh:boolean){
 const app=FISH_LABEL[tile.app];
 return zh?(tile.issueIds.length?'处理 ':'查看 ')+app:(tile.issueIds.length?'Open waiting task: ':'Open source: ')+app;
}