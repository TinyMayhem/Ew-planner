import test from 'node:test';
import assert from 'node:assert/strict';
import {professionMap,professionTotals,reviewAttendance,attendanceNames,actualAttendanceSummary} from '../assets/r4-poll-attendance.mjs';
const members=[{id:'a',display_name:'Tiny'},{id:'b',display_name:'Baba'},{id:'c',display_name:'Sea'},{id:'d',display_name:'Former',archived_at:'2026-01-01'}];
const aliases=[{member_id:'a',alias:'TinyMayhem'}];
test('profession matches names and aliases, unknowns remain unknown',()=>{const p=professionMap(members,aliases,[{source_member_id:'1',name:'TinyMayhem',source_payload:{profession:'engineer'}},{source_member_id:'2',name:'Baba',source_payload:{profession:'war_leader'}}],[]);assert.equal(p.get('a'),'engineer');assert.equal(p.get('b'),'war_leader');assert.equal(p.get('c'),undefined);const totals=professionTotals(members.slice(0,3),[{member_id:'a',response:'yes'},{member_id:'b',response:'no'}],members.map(m=>({...m,profession:p.get(m.id)})));assert.deepEqual(totals.total,{yes:1,no:1,maybe:0,missing:1,total:3});assert.equal(totals.engineer.yes,1);assert.equal(totals.unknown.missing,1)});
test('attendance deduplicates and rejects fuzzy and archived names',()=>{assert.deepEqual(reviewAttendance('Tiny, TinyMayhem\nBaba; Typo,Former',members,aliases),{matched:['a','b'],unmatched:['Typo','Former']})});

test('manual attendance matches resolve only explicitly confirmed names and deduplicate exact matches',()=>{const confirmed=new Map([['Typo','b'],['Deevi','c']]);assert.deepEqual(reviewAttendance('Tiny, Baba, Typo, Deevi, Unknown',members,aliases,confirmed),{matched:['a','b','c'],unmatched:['Unknown']});assert.deepEqual(reviewAttendance('Tiny, Typo',members,aliases),{matched:['a'],unmatched:['Typo']});assert.deepEqual(attendanceNames('Tiny; Tiny\nBaba'),['Tiny','Baba'])});
test('ambiguous attendance names require explicit selection; archived and unknown IDs cannot be confirmed',()=>{const ambiguous=[...aliases,{member_id:'b',alias:'Twin'},{member_id:'c',alias:'Twin'}];assert.deepEqual(reviewAttendance('Twin, Former, Unknown',members,ambiguous,new Map([['Twin','c'],['Former','d'],['Unknown','missing']])),{matched:['c'],unmatched:['Former','Unknown']});assert.deepEqual(reviewAttendance('Twin',members,ambiguous),{matched:[],unmatched:['Twin']})});
test('manual selections only apply to names in the current paste',()=>{assert.deepEqual(reviewAttendance('Baba',members,aliases,new Map([['Typo','c']])),{matched:['b'],unmatched:[]})});
import {readFileSync} from 'node:fs';
test('attendance editor uses collapsed details, ranked active member choices and blocks unresolved saves',()=>{const js=readFileSync(new URL('../assets/r4-polls.js',import.meta.url),'utf8');assert.match(js,/node\('details',null,'attendance-match'/);assert.match(js,/rankPollMemberMatches\(name,selectableMembers\(\),selectableAliases\(\)\)/);assert.match(js,/store\.attendanceMatches\.set\(name,select\.value\)/);assert.match(js,/store\.attendanceMatches\.clear\(\)/);assert.match(js,/!!preview\.unmatched\.length/);assert.match(js,/node\('details',null,'attendance-reviewed'\)/)});

test('actual attendance counts confirmed attendees by current profession and response including outside roster',()=>{
 const roster=['a','b','c','e','f','g'].map(id=>({id}));
 const people=[{id:'a',profession:'engineer'},{id:'b',profession:'war_leader'},{id:'c',profession:'engineer'},{id:'e',profession:'war_leader'},{id:'f',profession:'unknown'},{id:'g',profession:'engineer'},{id:'outside',profession:'engineer'}];
 const votes=[{member_id:'a',response:'yes'},{member_id:'b',response:'no'},{member_id:'c',response:'maybe'},{member_id:'e',response:'yes'},{member_id:'g',response:'yes'},{member_id:'outside',response:'no'}];
 const attendance=['a','b','c','f','outside','b'].map(member_id=>({member_id,status:'attended'})).concat({member_id:'e',status:'no_show'});
 const s=actualAttendanceSummary(roster,votes,people,attendance);
 assert.deepEqual(s.totals.total,{yes:1,no:1,maybe:1,missing:1,outside:1,total:5});
 assert.equal(s.totals.engineer.total,3);assert.equal(s.totals.war_leader.total,1);assert.equal(s.totals.unknown.total,1);
 assert.deepEqual(s.groups.no,['b']);assert.deepEqual(s.groups.outside,['outside']);assert.equal(s.yesVoters,3);assert.deepEqual(s.yesNotConfirmed,['e','g']);assert.equal(s.evidenceCount,6);
});
test('empty attendance does not imply verified no-shows; historical members with unknown professions remain counted',()=>{
 const empty=actualAttendanceSummary([{id:'a'}],[{member_id:'a',response:'yes'}],members,[]);
 assert.equal(empty.evidenceCount,0);assert.equal(empty.totals.total.total,0);assert.deepEqual(empty.yesNotConfirmed,['a']);
 const s=actualAttendanceSummary([{id:'d'}],[],[],[{member_id:'d',status:'attended'}]);assert.equal(s.totals.unknown.total,1);assert.equal(s.totals.total.missing,1);
});
test('poll overview renders saved attendance separately and provides an attendance editor shortcut',()=>{
 const js=readFileSync(new URL('../assets/r4-polls.js',import.meta.url),'utf8'),html=readFileSync(new URL('../lib/r4-polls-page.mjs',import.meta.url),'utf8');
 assert.match(js,/drawProfessions\(\);drawAttendanceSummary\(\);drawAttendance\(\)/);
 assert.match(js,/actualAttendanceSummary\(poll.roster,votes,store.members,attendance\)/);
 assert.match(js,/focus:'poll-attendance'/);assert.match(html,/poll-actual-title/);assert.match(html,/Said No, attended/);assert.match(html,/Attendance by vote and profession/);
});
