import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDsCsv,parseDsCsvOutcome,matchDsCsvRows,rankDsCsvMatches,dsCsvReviewState,parseDsCsvMatchMetadata,DS_TEAM_MAX,isDsFriday,latestDsFriday,dsTeamScoreCount} from '../assets/r4-ds-csv.mjs';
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
 assert.match(preview,/save\.disabled=upload\.busy\|\|result\.issues\.length>0\|\|over/);
 assert.equal((preview.match(/confirm\(/g)||[]).length,2); // One score save and one explicit new-member confirmation.
 assert.match(preview,/action:'create_members'/);
 assert.equal((preview.match(/document\.createElement\('select'\)/g)||[]).length,1);
 assert.match(page,/Only uncertain or duplicate matches need correction/);
});

test('DS dates resolve to Fridays, not the default Monday or current day',()=>{
 assert.equal(isDsFriday('2026-12-18'),true);
 assert.equal(isDsFriday('2026-12-14'),false);
 assert.equal(isDsFriday('2026-12-20'),false);
 assert.equal(isDsFriday('2026-02-30'),false);
 assert.equal(latestDsFriday('2026-12-20'),'2026-12-18');
 assert.equal(latestDsFriday('2026-12-18'),'2026-12-18');
 assert.equal(latestDsFriday('2026-12-14'),'2026-12-11');
});
test('DS CSV metadata isolates one team and one Friday date',()=>{
 assert.deepEqual(parseDsCsvMatchMetadata('date,team,member,points\n2026-12-18,A,Mo,12'),{team:'a',date:'2026-12-18'});
 assert.deepEqual(parseDsCsvMatchMetadata('member,points\nMo,12'),{team:null,date:null});
 assert.throws(()=>parseDsCsvMatchMetadata('date,team,member,points\n2026-12-14,A,Mo,12'),/Friday/);
 assert.throws(()=>parseDsCsvMatchMetadata('date,team,member,points\n2026-12-18,A,Mo,12\n2026-12-18,B,Tiny,20'),/separate files/);
 assert.throws(()=>parseDsCsvMatchMetadata('date,team,member,points\n2026-12-18,A,Mo,12\n2026-12-11,A,Tiny,20'),/one Friday/);
});
test('DS CSV always uses personal points rather than alliance or opponent score',()=>{
 const csv='date,team,alliance_score,opponent_score,member,points,result\n2026-12-18,B,252139,319308,Deggar,11468076,Loss';
 assert.deepEqual(parseDsCsv(csv),[{name:'Deggar',points:11468076}]);
 assert.deepEqual(parseDsCsv('member,score,points\nMo,1,300'),[{name:'Mo',points:300}]);
 assert.throws(()=>parseDsCsv('member,alliance_score,opponent_score\nMo,99,100'),/needs member_name and points/);
});
test('DS CSV caps one team at 30 and append counts unique players across old and new scores',()=>{
 const make=n=>'member_name,points\n'+Array.from({length:n},(_,i)=>'Player'+i+','+i).join('\n');
 assert.equal(DS_TEAM_MAX,30);
 assert.equal(parseDsCsv(make(30)).length,30);
 assert.throws(()=>parseDsCsv(make(31)),/1 to 30/);
 const old=Array.from({length:30},(_,i)=>({member_id:String(i)}));
 assert.equal(dsTeamScoreCount(old,[{memberId:'1'}],'append'),30);
 assert.equal(dsTeamScoreCount(old,[{memberId:'31'}],'append'),31);
 assert.equal(dsTeamScoreCount(old,[{memberId:'31'}],'replace'),1);
});
test('separate team CSV controls route the old scanner import to the safe reviewer',()=>{
 const page=readFileSync('lib/r4-stats-page.mjs','utf8'),client=readFileSync('assets/r4-stats.js','utf8'),wizard=readFileSync('assets/r4-screenshot-wizard.mjs','utf8'),api=readFileSync('api/r4-stats.mjs','utf8'),sql=readFileSync('supabase/r4-ds-friday-limits.sql','utf8');
 for(const team of ['a','b'])for(const field of ['date','mode','outcome','opponent','file','preview','status','review'])assert.ok(page.includes('id="ds-csv-'+field+'-'+team+'"'));
 assert.match(client,/meta.team&&meta.team!==team/);
 assert.match(client,/meta.date/);
 assert.match(wizard,/utw:open-ds-csv/);
 assert.doesNotMatch(wizard,/guessColumn|rowsFromCsv/);
 assert.match(api,/rows.length>DS_TEAM_MAX/);
 assert.match(api,/validDsDate\(eventDate\)/);
 assert.match(sql,/jsonb_array_length\(combined\)>30/);
 assert.match(sql,/extract\(isodow from p_date\)<>5/);
});

test('the separate team reviewers read date from CSV and save the correct team and individual score',async()=>{
 const {runInNewContext}=await import('node:vm');
 const {parseDsCsvOpponent}=await import('../assets/r4-ds-csv.mjs');
 class Element{
  constructor(tag,value=''){this.tag=tag;this.value=value;this.children=[];this.textContent='';this.disabled=false;this.files=[]}
  append(...children){this.children.push(...children)}
  replaceChildren(...children){this.children=children}
  setAttribute(){}
 }
 const elements={season:{selectedOptions:[{textContent:'Post S5'}]},'ds-date':new Element('input')},saved=[];
 for(const team of ['a','b'])for(const field of ['date','mode','outcome','opponent','file','preview','status','review']){
  elements['ds-csv-'+field+'-'+team]=new Element('input',field==='date'?'2026-12-11':field==='mode'?'append':'');
 }
 const makeFile=raw=>({size:raw.length,text:async()=>raw});
 elements['ds-csv-file-a'].files=[makeFile('date,team,member,alliance_score,points\n2026-12-18,A,Mo,9000,123')];
 elements['ds-csv-file-b'].files=[makeFile('date,team,member,alliance_score,points\n2026-12-18,B,Tiny,8000,456')];
 const roster=[{id:'mo',display_name:'Mo'},{id:'tiny',display_name:'Tiny'}];
 const source=readFileSync('assets/r4-stats.js','utf8');
 const script=source.slice(source.indexOf('const dsCsvState='),source.indexOf('function downloadDsCsvTemplate'));
 const ctx={state:{data:{},season:'post-s5'},$:id=>elements[id],text:(tag,value,cls)=>Object.assign(new Element(tag),{textContent:value||'',className:cls}),
  document:{createElement:tag=>new Element(tag)},Option:class extends Element{constructor(text,value){super('option',value);this.textContent=text}},
  fetch:async()=>({ok:true,json:async()=>({teams:[]})}),URLSearchParams,normalize:s=>String(s).toLowerCase(),fmt:n=>String(n),
  serverToday:()=> '2026-12-20',members:()=>roster,aliases:()=>[],dsOutcomeLabel:x=>x||'Not recorded',dsOpponentLabel:x=>x||'Not recorded',
  parseDsCsv,parseDsCsvOutcome,parseDsCsvOpponent,parseDsCsvMatchMetadata,matchDsCsvRows,rankDsCsvMatches,dsCsvReviewState,DS_TEAM_MAX,isDsFriday,dsTeamScoreCount,
  confirm:()=>true,post:async body=>saved.push(body),dsTeamBoards:async()=>{},loadDsArchive:async()=>{},candidates:async()=>{}};
 runInNewContext(script+'\nthis.preview=previewDsCsv;',ctx);
 await ctx.preview('a');await ctx.preview('b');
 assert.equal(elements['ds-csv-date-a'].value,'2026-12-18');
 assert.equal(elements['ds-csv-date-b'].value,'2026-12-18');
 const saveA=elements['ds-csv-review-a'].children.find(e=>e.tag==='button');
 const saveB=elements['ds-csv-review-b'].children.find(e=>e.tag==='button');
 assert.equal(saveA.disabled,false);assert.equal(saveB.disabled,false);
 await saveA.onclick();await saveB.onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(saved.map(({team,event_date,rows})=>({team,event_date,rows})))),[
  {team:'a',event_date:'2026-12-18',rows:[{name:'Mo',points:123}]},
  {team:'b',event_date:'2026-12-18',rows:[{name:'Tiny',points:456}]}
 ]);
 elements['ds-csv-file-a'].files=[makeFile('date,team,member,points\n2026-12-18,B,Tiny,456')];
 await ctx.preview('a');
 assert.match(elements['ds-csv-status-a'].textContent,/Use the separate Team B uploader/);
});

test('scoreboard CSV shortcuts reveal the upload workspace before opening the selected team picker',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync('assets/r4-stats.js','utf8');
 const script=source.slice(source.indexOf('function openDsTeamCsv('),source.indexOf('function openDsTeamScanner('));
 const calls=[],dates={a:{value:''},b:{value:''}},files={},panels={};
 let visible=false,readOnly=false;
 for(const team of ['a','b']){
  panels[team]={scrollIntoView(){assert.ok(visible);calls.push('scroll:'+team)}};
  files[team]={disabled:false,getAttribute:()=>readOnly?'true':null,focus(){assert.ok(visible);calls.push('focus:'+team)},click(){assert.ok(visible);calls.push('click:'+team)}};
 }
 const ctx={showTab(tab){assert.equal(tab,'ds');visible=false},isDsFriday,resetDsCsv:team=>calls.push('reset:'+team),
  dsCsvEl:(team,field)=>field==='date'?dates[team]:files[team],$:id=>panels[id.slice(-1)],
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},
  document:{dispatchEvent(event){assert.equal(event.type,'r4:focus');assert.equal(event.detail.focus,'ds-upload');visible=true;calls.push('reveal')}}};
 runInNewContext(script+'\nthis.open=openDsTeamCsv;',ctx);
 for(const team of ['a','b']){
  calls.length=0;ctx.open(team,'2026-12-25');
  assert.equal(dates[team].value,'2026-12-25');
  assert.deepEqual(calls,['reset:'+team,'reveal','scroll:'+team,'focus:'+team,'click:'+team]);
 }
 readOnly=true;calls.length=0;ctx.open('a','2026-12-25');
 assert.deepEqual(calls,['reset:a','reveal','scroll:a']);
});

