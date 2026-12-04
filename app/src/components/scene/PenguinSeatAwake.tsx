import { useId } from 'react';

/** Eye only: calibrated against cell #2; the scene's red chair and the seated body stay pixel-identical. */
export function PenguinSeatAwake() {
 const id=useId().replace(/:/g,'');
 const fade='penguin-eye-fade-'+id,mask='penguin-eye-mask-'+id;
 return <svg aria-hidden="true" data-penguin-seat-awake viewBox="0 0 627 627"
  className="pointer-events-none absolute inset-0 h-full w-full">
  <defs>
   <radialGradient id={fade}><stop offset=".72" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
   <mask id={mask}><ellipse cx="296" cy="222" rx="40" ry="33" fill={`url(#${fade})`}/></mask>
  </defs>
  <g mask={`url(#${mask})`}>
   <image x="107.3" y="-69.8" width="482.8" height="482.8"
    href="./assets/characters/penguin/chair-sleep/assets/head-awake.png"/>
  </g>
 </svg>;
}
