import './FishAttention.css';

export const ATTENTION_MARK={x:794,y:478,w:80,h:111};
export const ATTENTION_READY_MS=760;
export const ATTENTION_INTRO_MS=910;
export const ATTENTION_RECOVERY_MS=1090;
const FLOOR={x:790,y:726};
const root='/assets/characters/small-fish/attention-v2/';
const poses=['drop','flat','push','kneel','stand','mark'] as const;
type Pose=typeof poses[number];
const urls=Object.fromEntries(poses.map(pose=>[pose,root+pose+'.webp'])) as Record<Pose,string>;
export function preloadFishAttention(){
 for(const pose of poses){const image=new Image();image.src=urls[pose];}
}

export function FishAttention({drop,recover}:{drop:boolean;recover:boolean}) {
 const sprite=(pose:Pose)=><img className={'hearth-attention-sprite hearth-attention-'+pose} src={urls[pose]} alt="" draggable={false}/>;
 return <div data-fish-attention data-action-fall={drop&&!recover?'yes':undefined} data-fish-state={recover?'recovering':'waiting'} data-attention-intro={drop&&!recover?'yes':undefined} aria-hidden="true">
  <div className="hearth-attention-floor" style={{left:FLOOR.x,top:FLOOR.y}}>
   <div className="hearth-attention-shadow"/>
   {recover?<>
    <div className="hearth-attention-recovery-flat">{sprite('flat')}</div>
    {sprite('push')}{sprite('kneel')}{sprite('stand')}
   </>:<>
    {drop&&<div className="hearth-attention-descent">{sprite('drop')}</div>}
    <div className="hearth-attention-brace">
     <div className="hearth-attention-impact">{sprite('flat')}</div>
    </div>
   </>}
  </div>
  {!recover&&<div data-fish-attention-mark className="hearth-attention-mark" style={{left:ATTENTION_MARK.x,top:ATTENTION_MARK.y,width:ATTENTION_MARK.w,height:ATTENTION_MARK.h}}>
   <img src={urls.mark} alt="" draggable={false}/>
  </div>}
 </div>;
}

