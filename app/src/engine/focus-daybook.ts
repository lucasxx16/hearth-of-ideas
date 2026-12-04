import type { ArchiveRecord } from './types';

export type FocusDaybook = { rounds: Record<string, number>; packet: { at:number; ids:string[] } | null };
export const EMPTY_DAYBOOK: FocusDaybook = {rounds:{},packet:null};

export function localDay(ms:number){
 const d=new Date(ms);
 return [d.getFullYear(),d.getMonth()+1,d.getDate()].map((part,i)=>String(part).padStart(i===0?4:2,'0')).join('-');
}

export function readDaybook(raw:unknown):FocusDaybook {
 if(!raw||typeof raw!=='object')return EMPTY_DAYBOOK;
 const {rounds,packet}=raw as Partial<FocusDaybook>;
 const clean=Object.fromEntries(Object.entries(rounds??{}).filter(([day,n])=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isSafeInteger(n)&&n>0));
 return {rounds:clean,packet:packet&&Number.isFinite(packet.at)&&Array.isArray(packet.ids)&&packet.ids.length>0&&packet.ids.every(id=>typeof id==='string')?packet:null};
}

export const isFocusResult=(r:ArchiveRecord)=>r.dataSource==='live'&&r.event.type==='research.completed'&&Boolean(r.event.artifact);
