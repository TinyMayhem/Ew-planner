import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDsCsv,parseDsCsvOutcome,matchDsCsvRows,rankDsCsvMatches,dsCsvReviewState} from '../assets/r4-ds-csv.mjs';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
test('DS CSV recognizes exported columns, quoted scores and suffixes',()=>{
 assert.deepEqual(parseDsCsv('member_name,points\nMo,"1,200"\nTiny,12.5M'),[{name:'Mo',points:1200},{name:'Tiny',points:12500000}]);
 assert.deepEqual(parseDsCsv('player,score\nMo,0'),[{name:'Mo',points:0}]);
});
test('DS CSV blocks duplicates and invalid or missing scores',()=>{
 for(const raw of ['name,points\nMo,1\nmo,2','name,points\nMo,-1','name,points\nMo,','foo,bar\nMo,1'])assert.throws(()=>parseDsCsv(raw));
});
test('DS CSV only maps unique active members and known nicknames',()=>{
 const rows=[{name:'Old Name',points:5},{name:'Unknown',points:1},{name:'Archived',points:4}];
 assert.deepEqual(matchDsCsvRows(rows,[{id:'a',display_name:'Current'}],[{alias:'Old Name',member_id:'a'},{alias:'Archived',member_id:'b'}]).map(r=>r.memberId),['a',null,null]);
});
test('direct DS CSV controls use existing reviewed team save',()=>{
 const page=readFileSync('lib/r4-stats-page.mjs','utf8'),client=readFileSync('assets/r4-stats.js','utf8');
 for(const id of ['ds-csv-date','ds-csv-team','ds-csv-file','ds-csv-preview','ds-csv-template'])assert.ok(page.includes(id));
 assert.match(client,/revision:saved\?\.revision\?\?0,rows:payload/);
 for(const path of ['assets/r4-stats.js','lib/r4-stats-page.mjs']){
  const r=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 }
});

test('DS CSV result is optional and consistent for the whole team',()=>{
 assert.equal(parseDsCsvOutcome('member_name,points,outcome\nMo,1,Win\nTiny,2,won'),'win');
 assert.equal(parseDsCsvOutcome('player,score,result\nMo,1,lose'),'loss');
 assert.equal(parseDsCsvOutcome('player,score\nMo,1'),null);
 assert.throws(()=>parseDsCsvOutcome('player,score,outcome\nMo,1,win\nTiny,2,loss'));
});

test('DS auto-review accepts unique normalized and high-confidence names, not weak or ambiguous matches',()=>{
 const members=[
  {id:'a',display_name:'Ɖevi'},
  {id:'b',display_name:'HITMAŃ'},
  {id:'c',display_name:'King ToddO'},
  {id:'d',display_name:'MXﾟ'},
  {id:'e',display_name:'JustPressingButtons'},
  {id:'f',display_name:'Pųrge'},
  {id:'g',display_name:'Cranïum ໃᘏᗢ'},
  {id:'h',display_name:'Archived',archived_at:'2026-11-01'},
  {id:'i',display_name:'Foobár'},
  {id:'j',display_name:'Foo-bar'}
 ];
 const aliases=[{alias:'Cranium',member_id:'g'},{alias:'Purge',member_id:'f'}];
 const names=['Devi','HITMAN','King Todd0','MX°','JustPresingButtons','Pyrge','Cranium','Archived','Foo bar','Unknown'];
 const rows=matchDsCsvRows(names.map(name=>({name,points:10})),members,aliases);
 assert.deepEqual(rows.map(row=>row.memberId),['a','b','c','d','e',null,'g',null,null,null]);
 assert.equal(rows[4].matchType,'high-confidence');
 assert.equal(rows[8].matchType,'ambiguous');
 assert.equal(rankDsCsvMatches('Pyrge',members,aliases)[0].id,'f');
 assert.ok(rankDsCsvMatches('Archived',members,aliases).every(m=>m.id!=='h'));
});
test('DS review highlights only unmatched and duplicate identities and updates after manual correction',()=>{
 const rows=[
  {memberId:'a',matchType:'exact'},
  {memberId:null,matchType:'unmatched'},
  {memberId:'b',matchType:'normalized'},
  {memberId:'b',matchType:'confirmed'}
 ];
 assert.deepEqual(dsCsvReviewState(rows),{matched:[0],issues:[{index:1,reason:'Unmatched name'},{index:2,reason:'Duplicate member selection'},{index:3,reason:'Duplicate member selection'}],unmatched:1,duplicates:2});
 rows[1].memberId='c';rows[3].memberId='d';
 assert.deepEqual(dsCsvReviewState(rows),{matched:[0,1,2,3],issues:[],unmatched:0,duplicates:0});
});
test('DS preview contains one save action, collapsed matched scores and correction selectors only for issues',()=>{
 const client=readFileSync('assets/r4-stats.js','utf8'),page=readFileSync('lib/r4-stats-page.mjs','utf8');
 const preview=client.slice(client.indexOf('async function previewDsCsv'),client.indexOf('function downloadDsCsvTemplate'));
 assert.match(preview,/for\(const \{index,reason\} of result\.issues\)/);
 assert.match(preview,/text\('details',null,'ds-csv-matched'\)/);
 assert.match(preview,/save\.disabled=dsCsvBusy\|\|result\.issues\.length>0/);
 assert.equal((preview.match(/confirm\(/g)||[]).length,1);
 assert.equal((preview.match(/document\.createElement\('select'\)/g)||[]).length,1);
 assert.match(page,/Only uncertain or duplicate matches need correction/);
});
