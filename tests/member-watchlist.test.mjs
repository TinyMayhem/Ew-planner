import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWatchlist,watchWindow} from '../lib/member-watchlist.mjs';
const from='2026-11-12',to='2026-12-09',members=[{id:'a',display_name:'A'},{id:'b',display_name:'B'},{id:'arch',display_name:'Archived',archived_at:'2026-11-10'}];
const run=(extra={})=>buildWatchlist({members,from,to,...extra});
const get=(rows,id='a')=>rows.find(r=>r.id===id);
const daily=Array.from({length:10},(_,i)=>({memberId:'a',date:'2026-11-'+(15+i),points:0}));
const weekly=['2026-11-16','2026-11-23'].map(date=>({memberId:'a',date,points:0}));
const donations=weekly;
test('missing records and DS nonselection are neutral; archived members hidden',()=>{
 const rows=run();assert.equal(rows.length,2);assert.equal(get(rows).risk,0);assert.equal(get(rows).level,'none');assert.equal(get(rows).categories.ds.flag,false);
});
test('DS is positive credit only; duplicate reports on same date do not double credit',()=>{
 const base=run({daily,weekly,donations});
 const ds=[{memberId:'a',date:'2026-11-20',team:'a',points:1},{memberId:'a',date:'2026-11-20',team:'b',points:2},{memberId:'a',date:'2026-11-27',team:'b',points:100}];
 const withDs=get(run({daily,weekly,donations,ds}));
 assert.equal(withDs.dsCredit,4);assert.equal(withDs.risk,get(base).risk-4);assert.equal(withDs.categories.ds.flag,false);assert.equal(withDs.domains,get(base).domains);
});
test('weekly and daily flags do not create two independent domains',()=>{
 const a=get(run({daily,weekly}));assert.equal(a.flags.length,2);assert.equal(a.domains,1);assert.equal(a.level,'monitor');
 assert.equal(get(run({daily,weekly,donations})).domains,2);
});
test('poll no votes and incomplete/draft poll data are not attendance failures',()=>{
 const polls=['2026-11-20','2026-11-27','2026-12-04'].map((event_date,i)=>({id:String(i),event_date,status:i===2?'draft':'finalized',roster:[{id:'a'}]}));
 const a=get(run({polls,votes:[{poll_id:'0',member_id:'a',response:'no'}]}));
 assert.equal(a.categories.poll.recorded,2);assert.equal(a.categories.poll.no,1);assert.equal(a.categories.poll.misses,1);assert.equal(a.categories.poll.flag,false);assert.equal(a.categories.war.flag,false);
 assert.equal(get(run({polls})).categories.poll.flag,true);
 assert.equal(get(run({polls}),'b').categories.poll.recorded,0);
});
test('verified no-show counts, excused and unknown do not',()=>{
 const attendance=[{memberId:'a',date:'2026-11-20',kind:'war',status:'no_show'},{memberId:'a',date:'2026-11-21',kind:'war',status:'excused'},{memberId:'a',date:'2026-11-22',kind:'war',status:'unknown'}];
 const a=get(run({attendance,attendanceAvailable:true}));assert.equal(a.categories.war.recorded,1);assert.equal(a.categories.war.misses,1);assert.equal(a.categories.war.flag,true);
});
test('new owner reset excludes historical records and partial week is not scored',()=>{
 assert.equal(get(run({daily,weekly,reviewStarts:{a:'2026-11-29'}})).risk,0);
 const a=get(run({weekly:[...weekly,{memberId:'a',date:'2026-12-07',points:0}]}));assert.equal(a.categories.weekly.recorded,2);
 assert.deepEqual(watchWindow('2026-12-10'),{from,to});
});
