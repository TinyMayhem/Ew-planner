import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import rules from '../lib/double-train-rules.mjs';

const script=await readFile(new URL('../assets/double-train-desk.js',import.meta.url),'utf8');
const browserRules=vm.runInNewContext(script.slice(script.indexOf('const t=(()=>{'),script.indexOf('const desk='))+'\nt;');
const date='2026-12-26';
const order=['newer','never','oldest','middle'];
const vip=(id,d,n=1,source='r4')=>({id:id+'-'+d+'-'+n,train_date:d,train_no:n,source,vip_member_id:id});
const history=[
 vip('oldest','2026-11-26'),
 vip('oldest','2026-12-10'),
 vip('middle','2026-12-12'),
 vip('newer','2026-12-17'),
 vip('oldest','2026-12-31'),
 {train_date:'2026-12-24',train_no:1,source:'r4',member_id:'oldest'},
 vip('never','2026-12-19',1,'donations')
];
for(const [name,t] of [['server',rules],['browser',browserRules]]){
 test(name+' VIPs follow oldest recorded R4 VIP turn, independent of turn counts and conductor dates',()=>{
  assert.deepEqual(Array.from(t.rotationOrder({date,history,role:'vip',order,activeIds:new Set(order)})),['never','oldest','middle','newer']);
 });
 test(name+' continues VIP history before December 7 and uses stable roster order for missing history',()=>{
  assert.deepEqual(Array.from(t.rotationOrder({date,history:[vip('oldest','2026-11-26'),vip('middle','2026-12-03')],role:'vip',order,activeIds:new Set(order)})),['newer','never','oldest','middle']);
 });
 test(name+' orders VIPs from the same historical day by train number',()=>{
  assert.deepEqual(Array.from(t.rotationOrder({date,history:[vip('oldest','2026-12-19',2),vip('middle','2026-12-19',1)],role:'vip',order:['oldest','middle'],activeIds:new Set(order)})),['middle','oldest']);
 });
 test(name+' recommendations and backups respect longest VIP wait, cooldowns, skips and distinct daily seats',()=>{
  const rotation=['c1','c2','deferred','unavailable','blocked',...order];
  const input={date,mode:'r4',rotation,r4Ids:new Set(rotation),members:rotation.map(id=>({id,display_name:id,rank:4,inHive:true})),history:[...history.filter(a=>a.train_date!=='2026-12-24'),vip('blocked','2026-12-24')],vipSkips:['deferred'],exceptions:[{member_id:'unavailable',scope:'all',active:true,starts_on:'2026-12-21',ends_on:date}]};
  const slots=t.recommendDay(input).slots;
  assert.deepEqual(Array.from(slots,s=>[s.member_id,s.vip_member_id]),[['c1','never'],['c2','oldest']]);
  assert.deepEqual(Array.from(t.backupCandidates({...input,slots,trainNo:1,role:'vip'})),['middle','newer']);
 });
}
