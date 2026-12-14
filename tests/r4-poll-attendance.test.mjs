import test from 'node:test';
import assert from 'node:assert/strict';
import {professionMap,professionTotals,reviewAttendance} from '../assets/r4-poll-attendance.mjs';
const members=[{id:'a',display_name:'Tiny'},{id:'b',display_name:'Baba'},{id:'c',display_name:'Sea'},{id:'d',display_name:'Former',archived_at:'2026-01-01'}];
const aliases=[{member_id:'a',alias:'TinyMayhem'}];
test('profession matches names and aliases, unknowns remain unknown',()=>{const p=professionMap(members,aliases,[{source_member_id:'1',name:'TinyMayhem',source_payload:{profession:'engineer'}},{source_member_id:'2',name:'Baba',source_payload:{profession:'war_leader'}}],[]);assert.equal(p.get('a'),'engineer');assert.equal(p.get('b'),'war_leader');assert.equal(p.get('c'),undefined);const totals=professionTotals(members.slice(0,3),[{member_id:'a',response:'yes'},{member_id:'b',response:'no'}],members.map(m=>({...m,profession:p.get(m.id)})));assert.deepEqual(totals.total,{yes:1,no:1,maybe:0,missing:1,total:3});assert.equal(totals.engineer.yes,1);assert.equal(totals.unknown.missing,1)});
test('attendance deduplicates and rejects fuzzy and archived names',()=>{assert.deepEqual(reviewAttendance('Tiny, TinyMayhem\nBaba; Typo,Former',members,aliases),{matched:['a','b'],unmatched:['Typo','Former']})});
