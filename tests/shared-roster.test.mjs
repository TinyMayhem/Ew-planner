import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedThpRoster,vsRosterReview} from '../lib/shared-roster.mjs';
const directory=[{id:'a',display_name:'New Name'},{id:'b',display_name:'Recruit'},{id:'c',display_name:'Former',archived_at:'2026-12-01'}];
const aliases=[{member_id:'a',alias:'Old Name'}];
const source=[{source_member_id:'vs-a',name:'Old Name',synced_at:'2026-12-29',source_payload:{is_active:true}},{source_member_id:'vs-c',name:'Former',synced_at:'2026-12-29',source_payload:{is_active:true}},{source_member_id:'vs-new',name:'Unknown',synced_at:'2026-12-29',source_payload:{is_active:true}},{source_member_id:'stale',name:'Stale',synced_at:'2026-12-28',source_payload:{is_active:true}}];
test('shared roster contains confirmed active recruits and keeps the legacy THP identity',()=>{
 const result=sharedThpRoster(directory,aliases,source,[],[{source_member_id:'vs-a'}]);
 assert.deepEqual(result.map(m=>[m.id,m.name]),[['vs-a','New Name'],['b','Recruit']]);
 assert.ok(result[0].aliases.includes('Old Name'));
});
test('recruit keeps their Hub ID after VS identity appears if THP was saved',()=>{
 const result=sharedThpRoster(directory,aliases,[...source,{source_member_id:'vs-b',name:'Recruit'}],[],[{source_member_id:'b'}]);
 assert.equal(result.find(r=>r.member_id==='b').id,'b');
});
test('VS review reports only latest active unmatched and archived names',()=>{
 const result=vsRosterReview(directory,aliases,source,[]);
 assert.equal(result.activeCount,3);
 assert.deepEqual(result.issues.map(x=>[x.name,x.archived]),[['Former',true],['Unknown',false]]);
});
test('ambiguous names never attach to an arbitrary player',()=>{
 const result=sharedThpRoster(directory,[...aliases,{member_id:'b',alias:'Old Name'}],source,[]);
 assert.equal(result.find(r=>r.member_id==='a').id,'a');
});
