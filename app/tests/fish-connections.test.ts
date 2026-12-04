import {describe,it,expect} from 'vitest';
import {fishApp,fishLayout} from '../src/desktop/fish-connections';
import type {HearthAction} from '../src/desktop/HearthActionHook';
const action=(id:string,app:string,kind:'question'|'error'='question'):HearthAction=>({id,app,kind,title:id,url:''});
describe('desktop source fish',()=>{
 it('combines an app’s issues without stealing any other route',()=>{
  const a=[action('pi1','pi'),action('pi2','pi'),action('dsh1','dsh'),action('torch1','pytorch','error')];
  const f=fishLayout([{app:'claude-code',phase:'idle'}],a,[]);
  expect(f.map(x=>x.app)).toEqual(['pi','dsh','pytorch','claude-code']);
  expect(f[0].issueIds).toEqual(['pi1','pi2']);
  expect(f[0].rect).toEqual({x:794,y:478,w:80,h:111});
  expect(f.slice(0,3).map(x=>x.y)).toEqual([726,669,612]);
  for(const mark of f.slice(0,3)){expect(mark.rect.w).toBe(80);expect(mark.rect.h).toBe(111);}
 });
 it('clearing or parking one issue does not clear another backend',()=>{
  const a=[action('pi1','pi'),action('dsh1','dsh')];
  expect(fishLayout([],a,['pi1']).map(x=>x.issueIds)).toEqual([['dsh1']]);
  expect(fishLayout([],a.slice(0,1),[]).map(x=>x.issueIds)).toEqual([['pi1']]);
 });
 it('keeps local inference with Grok and never stages an Ollama fish',()=>{
  for(const app of ['ollama','llamacpp','llama.cpp','koboldcpp','lmstudio','grok']){
   expect(fishApp(app)).toBe(null);
   expect(fishLayout([],[action('one',app)],[])).toEqual([]);
  }
 });
 it('preserves native task IDs and hides working routing independently',()=>{
  const x=fishLayout([{app:'pi',phase:'busy',cue:'p1'},{app:'dsh',phase:'done',cue:'r2'}],[action('x','pytorch')],[]);
  expect(x.map(i=>[i.app,i.phase,i.cue])).toEqual([['pytorch','waiting',undefined],['pi','busy','p1'],['dsh','done','r2']]);
 });
});

import {piConnection} from '../src/desktop/useFishConnections';
describe('Pi actual heartbeat projection',()=>{
 it('flies only for a new live run, then waits offstage until terminal',()=>{
  const run={id:'live',phase:'busy' as const,at:3100,expires_at:9000};
  expect(piConnection([run],3600,3000)?.phase).toBe('leaving');
  expect(piConnection([run],5000,3000)?.phase).toBe('busy');
  expect(piConnection([run],3600,3300)?.phase).toBe('busy');
  expect(piConnection([run],9000,3000)).toBe(null);
 });
 it('never interprets a disconnect, old lease or another active session as success',()=>{
  const run={id:'run',phase:'done' as const,at:5000,expires_at:11000};
  expect(piConnection([run],5400,4000)?.phase).toBe('done');
  expect(piConnection([run],6100,4000)?.phase).toBe('idle');
  expect(piConnection([run],5400,5300)?.phase).toBe('idle');
  expect(piConnection([run,{id:'another',phase:'busy',at:1200,expires_at:9000}],5400,4000)?.phase).toBe('busy');
 });
});
import {observedFishConnections,PYTORCH_PROGRESS_LEASE_MS} from '../src/desktop/useFishConnections';
import type {ArchiveRecord} from '../src/engine/types';
const eventRecord=(seq:number,time:number,type:string,origin?:'pytorch'):ArchiveRecord=>({
 seq,receivedAt:time,origin,dataSource:origin?'test':'live',event:{type,event_id:'run-'+seq} as ArchiveRecord['event'],
});
describe('only live evidence keeps a fish awake',()=>{
 it('does not wake a fish for a prior launch or an archived PyTorch run',()=>{
  expect(observedFishConnections([eventRecord(1,10,'research.started','pytorch')],[],false,2000,1000)).toEqual([]);
  expect(fishLayout(observedFishConnections([],[],false,2000,1000),[
   action('dsh-wait','dsh'),action('claude-wait','claude-code')
  ],[]).map(x=>[x.app,x.phase])).toEqual([['claude-code','waiting'],['dsh','waiting']]);
  expect(fishLayout(observedFishConnections([],[],false,2000,1000),[],[])).toEqual([]);
 });
 it('removes the Pi idle fish and route at lease expiry without playing success',()=>{
  const lease={id:'pi-test',phase:'idle' as const,at:1000,expires_at:8000};
  expect(fishLayout(observedFishConnections([],[lease],false,7999,1000),[],[])[0].phase).toBe('idle');
  expect(fishLayout(observedFishConnections([],[lease],false,8000,1000),[],[])).toEqual([]);
 });
 it('expires PyTorch work without a heartbeat and removes the success fish after its cue',()=>{
  const active=eventRecord(1,1200,'research.progress','pytorch');
  expect(observedFishConnections([active],[],false,1300,1000)[0].phase).toBe('busy');
  expect(observedFishConnections([active],[],false,1200+PYTORCH_PROGRESS_LEASE_MS,1000)).toEqual([]);
  const done=eventRecord(2,2000,'research.completed','pytorch');
  expect(observedFishConnections([active,done],[],false,2100,1000)[0].phase).toBe('done');
  expect(observedFishConnections([active,done],[],false,3050,1000)).toEqual([]);
  expect(observedFishConnections([active,eventRecord(2,1500,'system.disconnected','pytorch')],[],false,1550,1000)).toEqual([]);
 });
 it('keeps idle Deeplurk only while a live stream is connected, never replaying stale work',()=>{
  const older=eventRecord(1,1200,'research.started');
  expect(observedFishConnections([older],[],false,1600,1000)).toEqual([]);
  expect(observedFishConnections([older],[],true,1600,1000,1400)).toEqual([{app:'deeplurk',phase:'idle'}]);
  expect(observedFishConnections([older,eventRecord(2,1500,'research.progress')],[],true,1600,1000,1400)[0].phase).toBe('busy');
 });
});
