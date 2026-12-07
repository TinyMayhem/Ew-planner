import test from 'node:test';
import assert from 'node:assert/strict';
import {saveContestStandings,rouletteSaveTies,validateSaveTieOrder} from '../lib/vs-save-contest.mjs';
import t from '../lib/double-train-rules.mjs';
const rows=(id,values)=>values.map((points,i)=>({member_id:id,day_number:i+2,points}));
test('absolute distance, excludes incomplete and ignores other days',()=>{
 const r=saveContestStandings([...rows('exact',[7200000,7200000,7200000]),...rows('above',[7200000,7200000,7200100]),...rows('below',[7199900,7200000,7200000]),...rows('far',[7200000,7200000,7300000]),...rows('missing',[7200000,7200000]),{member_id:'exact',day_number:1,points:999999999}]);
 assert.equal(r.standings[0].member_id,'exact');assert.equal(r.standings[0].distance,0);
 assert.deepEqual(r.standings.slice(1,3).map(x=>x.distance),[100,100]);assert.equal(r.standings[3].member_id,'far');
 assert.deepEqual(r.incomplete,[{member_id:'missing',missing:[4]}]);assert.deepEqual(r.missingDays,[]);
});
test('missing entire day never counts as zero; reported zero is a score',()=>{
 const r=saveContestStandings([...rows('a',[0,7200000]),{member_id:'b',day_number:4,points:null}]);assert.deepEqual(r.missingDays,[4]);assert.equal(r.standings.length,0);
 assert.equal(saveContestStandings(rows('a',[0,7200000,7200000])).standings[0].total,14400000);
});
test('only tied groups are shuffled',()=>{
 const r=saveContestStandings([...rows('a',[7200000,7200000,7200000]),...rows('b',[7200001,7200000,7200000]),...rows('c',[7199999,7200000,7200000]),...rows('d',[7200100,7200000,7200000])]);const rolled=rouletteSaveTies(r.standings,()=>0);
 assert.deepEqual(rolled.map(x=>x.member_id),['a','c','b','d']);
});
test('save contest shares VS cooldown and independent VIP logic',()=>{
 const date='2026-12-20',members=['a','b','c','d','e','f'].map(id=>({id,display_name:id}));
 const history=[{id:'x',train_date:'2026-12-13',train_no:1,source:'vs',member_id:'a',vip_member_id:'b'}];
 const advice=t.recommendDay({date,mode:'save',members,history,manualRanking:['a','b','c','d','e','f']});
 assert.deepEqual(advice.slots.map(x=>x.member_id),['b','c']);assert.deepEqual(advice.slots.map(x=>x.vip_member_id),['a','d']);
 assert.equal(t.categoryOf({source:'save',train_date:date}),'vs');
 assert.equal(t.categoryOf({source:'manual',slot:'VS Save Contest',train_date:date}),'vs');
 assert.ok(t.eligibility({id:'a',role:'conductor',date,mode:'save',members,history}).length);
 assert.ok(t.eligibility({id:'b',role:'vip',date,mode:'save',members,history}).length);
 assert.ok(t.eligibility({id:'a',role:'vip',date,mode:'save',members,history,exceptions:[{member_id:'a',scope:'vs',active:true,starts_on:date,ends_on:date}]}).length);
});

test('manual in-game order may only reorder exact ties',()=>{
 const standings=[{member_id:'a',distance:0},{member_id:'b',distance:10},{member_id:'c',distance:10},{member_id:'d',distance:20}];
 assert.equal(validateSaveTieOrder(standings,['a','c','b','d']),true);
 assert.equal(validateSaveTieOrder(standings,['b','a','c','d']),false);
 assert.equal(validateSaveTieOrder(standings,['a','b','b','d']),false);
});
