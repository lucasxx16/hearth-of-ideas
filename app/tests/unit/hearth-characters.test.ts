import { describe, expect, it } from 'vitest';
import { claudeNotes, reviewTray } from '../../src/desktop/HearthCharacters';
import type { ArchiveRecord, EventType, Verdict } from '../../src/engine/types';

function rec(seq:number,type:EventType,verdict:Verdict,opts:{id?:string;attempt?:string;source?:ArchiveRecord['dataSource'];provider?:string}={}):ArchiveRecord {
 const dataSource=opts.source??'live',timestamp='2026-12-03T08:30:00+00:00';
 return {seq,receivedAt:Date.parse(timestamp),dataSource,event:{
  event_id:'row-'+seq,type,timestamp,
  artifact:{run_id:'run',candidate_id:opts.id??'a',title:'Fixture',summary:'Evidence',source_url:'https://example.com/source',verdict,verdict_reason:'Recorded reason',timestamp,is_replay:dataSource==='replay'},
  ...(opts.attempt?{review_provenance:{attempt_id:opts.attempt,model:'claude-fixture',provider:opts.provider??'anthropic',simulated:dataSource==='test'}}:{})
 }};
}

describe('Hearth companion evidence',()=>{
 it('removes resolved reviews and keeps historical items visibly separate from live',()=>{
  const rows=[rec(1,'research.completed','pending'),rec(2,'review.accepted','accepted'),
   rec(3,'research.completed','pending',{source:'replay'}),rec(4,'review.revision_requested','revision_requested',{id:'b'}),
   rec(5,'review.blocked','blocked',{id:'c',source:'test'})];
  expect(reviewTray(rows).map(x=>[x.seq,x.dataSource])).toEqual([[4,'live'],[3,'replay']]);
 });
 it('does not let an unmatched or anonymous review masquerade as Claude',()=>{
  const rows=[rec(1,'review.started','pending',{attempt:'A'}),rec(2,'review.accepted','accepted',{attempt:'wrong'}),
   rec(3,'review.rejected','rejected'),rec(4,'review.revision_requested','revision_requested',{attempt:'A'})];
  expect(claudeNotes(rows).map(x=>x.seq)).toEqual([4]);
 });
 it('does not show a verified test-only review as genuine',()=>{
  const rows=[rec(1,'review.started','pending',{attempt:'A',source:'test'}),
   rec(2,'review.accepted','accepted',{attempt:'A',source:'test'})];
  expect(claudeNotes(rows)).toEqual([]);
 });
});
