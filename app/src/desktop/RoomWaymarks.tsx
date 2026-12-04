import './RoomWaymarks.css';

export type Waymark = 'archive' | 'run' | 'menu';
export const waymarks = {
 archive: {x:1308,y:405,w:106,h:68},
 run: {x:1055,y:505,w:139,h:58},
 menu: {x:1554,y:57,w:140,h:40},
} satisfies Record<Waymark,{x:number;y:number;w:number;h:number}>;

export function waymarkText(id:Waymark,zh:boolean){
 if(id==='archive')return {text:zh?'档案室':'Archive',label:zh?'进入档案室':'Enter archive'};
 if(id==='run')return {text:zh?'屋顶跑酷':'Rooftop Run',label:zh?'屋顶跑酷':'Rooftop Run'};
 return {text:zh?'档案设置':'Settings',label:zh?'档案设置':'Archive settings'};
}

export function WaymarkFace({id,caption}:{id:Waymark;caption:string}){
 if(id==='archive'||id==='run')return <>
  <svg className="waymark-object" viewBox={id==='archive'?'0 0 106 68':'0 0 139 58'} aria-hidden="true">
   {id==='archive'?<>
    <defs>
     <linearGradient id="archive-carved-walnut" x2=".13" y2="1">
      <stop stopColor="#695344"/><stop offset=".46" stopColor="#4b3630"/><stop offset="1" stopColor="#342623"/>
     </linearGradient>
    </defs>
    <path d="M12 19l4-4h74l4 4v30l-4 4H16l-4-4Z" fill="#241716" opacity=".74" transform="translate(0 2)"/>
    <path d="M12 19l4-4h74l4 4v30l-4 4H16l-4-4Z" fill="url(#archive-carved-walnut)" stroke="#271e1c"/>
    <path d="M17 18h72l2 2v28l-2 2H17l-2-2V20Z" fill="none" stroke="#b79362" strokeOpacity=".58"/>
    <path d="M19 22c9 1 13-1 20-1m28 25c9 1 14-1 20-2m-67 2 12 1" fill="none" stroke="#b99778" strokeOpacity=".23"/>
    <path d="M47 26q3-2 6 0 3-2 6 0v5q-3-2-6 0-3-2-6 0Z m6 0v5" fill="none" stroke="#d2ad77" strokeWidth=".9" strokeLinejoin="round"/>
    <circle cx="19" cy="34" r="1.1" fill="#bc9769"/><circle cx="87" cy="34" r="1.1" fill="#bc9769"/>
   </>:<>
    <defs>
     <linearGradient id="roof-smoked-bronze" x2=".25" y2="1">
      <stop stopColor="#5a5b4b"/><stop offset=".46" stopColor="#42483e"/><stop offset="1" stopColor="#292e2b"/>
     </linearGradient>
    </defs>
    <path d="M25 14h88l5 5v19l-5 5H25l-5-5V19Z" fill="#1f1714" opacity=".79" transform="translate(0 3)"/>
    <path d="M25 14h88l5 5v19l-5 5H25l-5-5V19Z" fill="url(#roof-smoked-bronze)" stroke="#25231e"/>
    <path d="M26 16.5h86l3.5 3.5v17l-3.5 3.5H26L22.5 37V20Z" fill="none" stroke="#bca278" strokeOpacity=".56"/>
    <path d="M28 25q6-3 12-1m59 13q6 2 13-1M30 36l9 1" fill="none" stroke="#cbb28b" strokeOpacity=".18"/>
    <path d="M31 31l4-5 3 3 3-5 5 7m-3-4v-3m-11 9h12" fill="none" stroke="#d1b786" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="110" cy="29" r="1.2" fill="#ad956e"/>
   </>}
  </svg>
  <span className={`waymark-object-caption waymark-object-caption--${id}`}>{caption}</span>
 </>;
 const g='waymark-metal-menu';
 return <><svg className="waymark-plate" viewBox="0 0 140 44" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id={g} x2=".14" y2="1" gradientUnits="objectBoundingBox">
 <stop offset="0" stopColor="#e7c998"/>
 <stop offset=".56" stopColor="#c6a372"/>
 <stop offset="1" stopColor="#a58054"/>
 </linearGradient></defs>
 <path d="M4 8 10 4 130 4 136 8 136 37 130 41 10 41 4 37Z" fill="#332016" opacity=".92"/>
 <path d="M4 7 10 3 130 3 136 7 136 34 130 38 10 38 4 34Z" fill={`url(#${g})`} stroke="#68421e" strokeWidth="1.8"/>
 <path d="M12 6h116m-116 29h116" stroke="#673f20" strokeOpacity=".53"/>
 <path d="M12 7h116m-116 27h116" stroke="#ffedac" strokeOpacity=".49"/>
 <circle cx="9" cy="21" r="2.1" fill="#6c472a" stroke="#d4a773" strokeWidth=".65"/>
 <circle cx="131" cy="21" r="2.1" fill="#6c472a" stroke="#d4a773" strokeWidth=".65"/>
 <path d="m17 10 12-1m84 23 5-1m-100 1 4-.5m94-22 6 1" stroke="#784f29" strokeOpacity=".27"/>
 </svg>
 <span className="waymark-inscription">
 <svg viewBox="0 0 20 20" aria-hidden="true">
 <path d="M3.5 5.5h13m-13 4.5h13m-13 4.5h13M7 4v3m6 1.5v3M8 13v3"/>
 </svg>
 <span>{caption}</span>
 <span className="waymark-arrow" aria-hidden="true">›</span>
 </span></>;
}

