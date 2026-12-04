import type { CellRect } from '../../assets/asset-sources';

export type FishDeliveryKind = 'pytorch' | 'mixed';
type Pin = readonly [x:number, y:number, degrees:number];
type OutfitPose = { hat:Pin; bag:Pin; scale?:number };
/**
 * Hand-pinned to the source atlas, not to the viewport. Coordinates are relative
 * to each cel, so helmet and kit stay attached through roll, squash and land.
 */
const roll: readonly OutfitPose[] = [
 {hat:[174,55,-10],bag:[216,184,-13]},
 {hat:[179,83,-10],bag:[215,210,-16]},
 {hat:[191,109,-8],bag:[221,218,-12]},
 {hat:[206,135,12],bag:[189,230,12]},
 {hat:[209,123,43],bag:[183,235,26]},
 {hat:[224,150,68],bag:[165,218,51]},
 {hat:[223,248,-33],bag:[153,152,159]},
 {hat:[190,243,-51],bag:[164,157,-158]},
 {hat:[111,121,-29],bag:[177,209,-29]},
 {hat:[175,109,15],bag:[179,233,20]},
 {hat:[177,100,8],bag:[181,219,16]},
 {hat:[168,78,-7],bag:[176,213,-8]},
 {hat:[164,83,-13],bag:[210,229,-11]},
 {hat:[162,71,-11],bag:[207,216,-8]},
 {hat:[146,63,-11],bag:[195,221,-5]},
 {hat:[139,58,-10],bag:[188,216,-7]},
];
const standing: OutfitPose={hat:[222,61,-5],bag:[250,248,-6],scale:1.23};
const seated: OutfitPose={hat:[529,169,-4],bag:[625,638,-4],scale:4};

const move=(pin:Pin,scale:number)=>`translate(${pin[0]} ${pin[1]}) rotate(${pin[2]}) scale(${scale})`;

function outfitPose(sourceId:string, cell:CellRect): OutfitPose|null {
 if(sourceId==='src.fish.fall_roll'){
  const offsetX=[0,312,623,934].indexOf(cell.x);
  const offsetY=[0,316,632,947].indexOf(cell.y);
  if(offsetX>=0&&offsetY>=0)return roll[offsetY*4+offsetX]??null;
 }
 if(sourceId==='src.fish.tap_peace')return standing;
 if(sourceId==='src.fish.rest_seated')return seated;
 return null;
}

export function FishDeliveryOutfit({kind,sourceId,cell}: {kind:FishDeliveryKind;sourceId:string;cell:CellRect}) {
 const pose=outfitPose(sourceId,cell);
 if(!pose)return null;
 const scale=pose.scale??1;
 return <svg aria-hidden="true" data-fish-outfit={kind} viewBox={`0 0 ${cell.w} ${cell.h}`}
   className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
  {kind==='pytorch'&&<g transform={move(pose.hat,scale)} strokeLinecap="round" strokeLinejoin="round">
   {/* Worn amber goggles strapped to her copper pot, leaving her eyes visible. */}
   <path d="M-54 3Q-22-13 0-9 28-11 53 2l-2 10Q24-1 0 1-25 0-52 13Z" fill="#353a33" stroke="#302329" strokeWidth="3"/>
   <path d="M-51 5Q-22-8 4-7M35-3l14 6" fill="none" stroke="#8d8564" strokeWidth="2"/>
   <path d="M-42-1-36-12-14-16-7-12-5-4 5-4 7-12 14-16 34-13 42-4 42 9 35 16 14 16 6 10 3 5-4 5-8 10-16 15-33 15-42 9Z"
    fill="#33282e" stroke="#271c24" strokeWidth="3"/>
   <path d="M-37-1-32-9-16-12-10-8-10 5-17 10-32 11-38 5ZM10-6l6-6 16 2 6 7v8l-6 6H16l-6-6Z"
    fill="#a65830" stroke="#d59c5b" strokeWidth="2.8"/>
   <path d="M-34 0-24-4-12-7-14-9-30-6Zm47-3 6-5 15 4-1 2-11-2-7 3Z" fill="#f2d894" opacity=".78"/>
   <path d="M-34 4l6 3m46 1 10 1" stroke="#6f4550" strokeWidth="2" fill="none"/>
   <path d="M-4-7H4M-36-7l4-3m48-4 6 1" stroke="#ffdb98" strokeWidth="1.4" fill="none"/>
  </g>}
  <g transform={move(pose.bag,scale)} strokeLinecap="round" strokeLinejoin="round">
   <path d="M-56-58Q-45-45-31-18-23-9-16-5" fill="none" stroke="#2d2631" strokeWidth="10"/>
   <path d="M-56-58Q-45-45-31-18-23-9-16-5" fill="none" stroke={kind==='pytorch'?'#7e6b4e':'#896047'} strokeWidth="5"/>
   <path d="m-51-48 3-2 7 8-4 3z" fill="#c49d62" stroke="#3b2b2b" strokeWidth="1.4"/>
   {kind==='pytorch' ? <>
    <path d="M-18-12Q-19-26-11-26H6Q14-25 14-12" fill="none" stroke="#342630" strokeWidth="7"/>
    <path d="M-18-14Q-18-23-11-23H6q5 1 5 9" fill="none" stroke="#a0875a" strokeWidth="2"/>
    <path d="M-29-16h47l10 6v31l-8 7h-49l-6-7v-31Z" fill="#323b3c" stroke="#27212c" strokeWidth="4"/>
    <path d="M-27-10h45l3 5v23l-5 5h-47V-5Z" fill="#626b55" stroke="#9b895e" strokeWidth="1.7"/>
    <path d="M22-8l4-1v28l-6 6v-8Z" fill="#414b43"/>
    <path d="M-31-2h52M-29 17H9" stroke="#392e2a" strokeWidth="2" fill="none"/>
    <path d="M-21-5h7v8h-7zm29 0h7v8H8z" fill="#cea36c" stroke="#5a4236" strokeWidth="1.4"/>
    <path d="M-6 7h9l3 3v4h-15v-4Z" fill="#ba7b4a"/>
    <circle cx="12" cy="12" r="2.2" fill="#e5bf72"/>
    <path d="M-32 12v6l3 4m46-29 3 4m-44-6h11" fill="none" stroke="#caaf7e" strokeWidth="1.4"/>
   </> : <>
    <path d="M-28-14H19l8 8v27l-6 5h-48l-6-6V-7Z" fill="#5c403d" stroke="#302530" strokeWidth="4"/>
    <path d="M-27-12h47l5 6v13l-13 8h-27l-15-8V-6Z" fill="#996648" stroke="#af8359" strokeWidth="1.8"/>
    <path d="m-9-5 12 0 4 5-4 6H-9l-4-6Z" fill="#d7b77c" stroke="#735342" strokeWidth="1.6"/>
    <path d="m-9-3 6 5 7-5m-24 17 3 4h30" fill="none" stroke="#654337" strokeWidth="1.6"/>
   </>}
  </g>
 </svg>;
}
