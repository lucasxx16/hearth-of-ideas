import type {AgentEvent,EventType} from './types';

export interface PyTorchReport {
 schema:1;event_id:string;run_id:string;stage:'started'|'progress'|'completed'|'failed';title:string;
 step?:number|null;loss?:number|null;checkpoint?:string|null;summary?:string|null;
}
const stageEvent:Record<PyTorchReport['stage'],EventType>={
 started:'research.started',progress:'research.progress',completed:'research.completed',failed:'research.failed',
};

export function localTrainingEvent(raw:unknown, now:number):AgentEvent|null {
 if(!raw||typeof raw!=='object')return null;
 const r=raw as Partial<PyTorchReport>;
 if(r.schema!==1||typeof r.event_id!=='string'||!/^[0-9a-f]{32}$/.test(r.event_id)
 ||typeof r.run_id!=='string'||!r.run_id.trim()||r.run_id.length>128
 ||typeof r.title!=='string'||!r.title.trim()||r.title.length>512
 ||typeof r.stage!=='string'||!Object.hasOwn(stageEvent,r.stage))return null;
 const timestamp=new Date(now).toISOString();
 const fields=[typeof r.summary==='string'?r.summary.slice(0,4096):''];
 if(Number.isSafeInteger(r.step)&&r.step!>=0)fields.push('Step: '+r.step);
 if(typeof r.loss==='number'&&Number.isFinite(r.loss))fields.push('Loss: '+r.loss);
 if(typeof r.checkpoint==='string'&&r.checkpoint.trim())fields.push('Checkpoint: '+r.checkpoint.slice(0,4096));
 const summary=fields.filter(Boolean).join('\n');
 const run='pytorch:'+r.run_id;
 return {event_id:'pytorch:'+r.event_id,type:stageEvent[r.stage],timestamp,
  message:[r.title,summary].filter(Boolean).join(' · ').slice(0,2000),
  ...(r.stage==='completed'||r.stage==='failed'?{artifact:{
   run_id:run,candidate_id:run,title:r.title,summary,source_url:'',
   verdict:'unknown' as const,verdict_reason:'Local training report (not a review verdict).',
   timestamp,is_replay:false,
  }}:{})};
}
