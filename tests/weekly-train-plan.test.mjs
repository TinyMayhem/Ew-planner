import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifiedRoulette,planTrainWeek} from '../lib/weekly-train-plan.mjs';
import train from '../lib/double-train-rules.mjs';
const week='2026-12-27';
const members=Array.from({length:60},(_,i)=>({id:'m'+i,display_name:'Member '+i,rank:i>=49?4:3,train_benched:i===0}));
const ranking=members.map((m,i)=>({member_id:m.id,points:1e8-i*1000}));
const r4Ids=new Set(members.filter(m=>m.rank===4).map(m=>m.id));
const args={week,members,history:[],exceptions:[],r4Ids,ranking,donations:ranking,teamA:ranking,teamB:ranking.slice(10),saveWeek:false,rouletteIds:ranking.map(r=>r.member_id),randomIndex:()=>0};
test('eligible previous-week roulette needs all six recorded daily minimums and weekly total',()=>{
 const daily=[1,2,3,4,5,6].flatMap(d=>[{member_id:'a',day_number:d,points:7200000},{member_id:'b',day_number:d,points:d===2?7199999:9000000},{member_id:'c',day_number:d,points:d===6?null:9000000}]);
 assert.deepEqual(qualifiedRoulette(['a','b','c'].map(member_id=>({member_id,points:45000000})),daily),['a']);
});
test('weekly assignment fills fourteen seats, respects blacklist, leadership, day and weekly role cooldowns',()=>{
 const result=planTrainWeek(args);assert.equal(result.added.length,14,JSON.stringify(result.pending));assert.equal(result.pending.length,0);
 assert.equal(new Set(result.added.map(a=>a.member_id)).size,14);
 assert.equal(new Set(result.added.map(a=>a.vip_member_id)).size,14);
 for(const a of result.added){assert.notEqual(a.member_id,'m0');assert.notEqual(a.vip_member_id,'m0');assert.equal(r4Ids.has(a.member_id),a.source==='r4');assert.equal(r4Ids.has(a.vip_member_id),a.source==='r4');}
 for(const date of new Set(result.added.map(a=>a.train_date)))assert.equal(new Set(result.added.filter(a=>a.train_date===date).flatMap(a=>[a.member_id,a.vip_member_id])).size,4);
});
test('existing pairs not overwritten, absent roulette qualifiers left pending',()=>{
 const initial=planTrainWeek(args).added[0];const result=planTrainWeek({...args,history:[initial],rouletteIds:[]});
 assert.ok(!result.added.some(a=>a.train_date===initial.train_date&&a.train_no===initial.train_no));assert.equal(result.pending.filter(p=>p.mode==='roulette').length,2);
});
test('save contest uses ranked distance order and absent data leaves both VS trains open',()=>{
 const result=planTrainWeek({...args,saveWeek:true,saveContest:{missingDays:[2],standings:[]}});
 assert.equal(result.pending.filter(p=>p.mode==='save').length,2);
});

test('Sunday–Saturday assignment boundary and score week dates match game cycle',()=>{
 assert.equal(train.weekStart('2026-12-27'),'2026-12-27');
 assert.equal(train.weekStart('2027-01-02'),'2026-12-27');
 assert.equal(train.weekStart('2027-01-03'),'2027-01-03');
 for(const mode of ['vs','save','donations','ds','roulette']){
  assert.equal(train.sourceWeek('2026-12-27',mode),'2026-12-21');
  assert.equal(train.sourceWeek('2027-01-03',mode),'2026-12-28');
 }
 assert.equal(train.sourceWeek('2027-01-01','roulette'),'2026-12-21');
 assert.equal(train.shift(train.sourceWeek('2027-01-03','vs'),5),'2027-01-02');
 const result=planTrainWeek(args);assert.equal(result.week,'2026-12-27');assert.equal(result.end,'2027-01-02');
 assert.equal(result.added.filter(r=>r.train_date==='2026-12-27'&&r.source==='vs').length,2);
 assert.throws(()=>planTrainWeek({...args,week:'2026-12-28'}),/Sunday/);
});
test('Saturday and the preceding Sunday share weekly cooldown, next Sunday resets it',()=>{
 const award={id:'prior',train_date:'2026-12-27',train_no:1,source:'vs',member_id:'m1',vip_member_id:'m2'};
 const options={id:'m1',role:'conductor',mode:'vs',members,history:[award],exceptions:[],r4Ids};
 assert.ok(train.eligibility({...options,date:'2027-01-02'}).some(s=>s.includes('server week')));
 assert.ok(!train.eligibility({...options,date:'2027-01-03'}).some(s=>s.includes('server week')));
});
