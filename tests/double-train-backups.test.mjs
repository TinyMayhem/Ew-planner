import test from 'node:test';
import assert from 'node:assert/strict';
import t from '../lib/double-train-rules.mjs';
const members=['a','b','c','d','e','f','g','h','i','j','k','l'].map(id=>({id,display_name:id,rank:3,inHive:true}));
const teamA=['a','b','c','d','e','f'].map((id,i)=>({id,points:100-i}));
const teamB=['g','h','i','j','k','l'].map((id,i)=>({id,points:100-i}));
const base={date:'2026-12-14',mode:'ds',members,teamA,teamB,r4Ids:new Set(),history:[]};
test('DS backups use each team ranking and exclude all four selected seats',()=>{
 const slots=t.recommendDay(base).slots;
 assert.deepEqual(slots.map(s=>[s.member_id,s.vip_member_id]),[['a','b'],['g','h']]);
 assert.deepEqual(t.backupCandidates({...base,slots,trainNo:1,role:'conductor'}),['c','d','e']);
 assert.deepEqual(t.backupCandidates({...base,slots,trainNo:2,role:'vip'}),['i','j','k']);
 slots[0].member_id='i';
 assert.deepEqual(t.backupCandidates({...base,slots,trainNo:2,role:'vip'}),['j','k','l']);
});
test('backups honor weekly cooldown, eligibility, exceptions, VIP deferrals and no roulette ranking',()=>{
 const slots=t.recommendDay(base).slots;
 const input={...base,slots,trainNo:1,role:'vip',vipSkips:['c'],exceptions:[{member_id:'d',scope:'all',active:true,starts_on:'2026-12-14',ends_on:'2026-12-20'}],history:[{id:'prior',train_date:'2026-12-07',source:'ds',member_id:'x',vip_member_id:'e'}]};
 assert.deepEqual(t.backupCandidates(input),['f']);
 assert.deepEqual(t.backupCandidates({...input,mode:'roulette'}),[]);
});
test('backup ranking for donations respects independent role cooldowns',()=>{
 const input={...base,mode:'donations',date:'2026-12-15',ranking:teamA.concat(teamB),history:[{id:'prior',train_date:'2026-12-14',source:'ds',member_id:'c',vip_member_id:'d'}],slots:[{train_no:1,member_id:'a',vip_member_id:'b'},{train_no:2,member_id:'g',vip_member_id:'h'}],trainNo:1,role:'conductor'};
 assert.ok(!t.backupCandidates(input).includes('c'));
 assert.ok(t.backupCandidates(input).includes('d'));
});

// Keep the mobile backup list closed by default, and close it on selection.
test('backup UI uses a native collapsed disclosure and responsive train cards',async()=>{
 const {readFile}=await import('node:fs/promises');
 const js=await readFile(new URL('../assets/double-train-desk.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../assets/double-train-desk.css',import.meta.url),'utf8');
 const render=js.slice(js.indexOf('function renderBackups('),js.indexOf('function suggest('));
 assert.ok(render.includes("el('details','','dt-seat-backups')"));
 assert.ok(render.includes("el('summary',ids.length+"));
 assert.ok(render.includes('panel.open=false;'));
 assert.ok(!render.includes('panel.open=true'));
 assert.ok(css.includes('#double-train-desk #trains,#double-train-desk #double-trains{grid-template-columns:minmax(0,1fr)}'));
});
