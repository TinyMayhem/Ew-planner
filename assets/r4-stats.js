import {activeMembers,activeAliases,searchActiveMembers} from './r4-active-members.mjs';
import {csvForReport,guessColumn,targetFromCsvDate,validTarget,rowsFromCsv,isRealDate} from './r4-csv-utils.mjs';
import {archivedWeeks,vsWeekSlots,vsLeaderboard,vsMissingDaily,weekOf,scoreFlag} from './r4-vs-archive.mjs';
import {stageForDate,stageRange,trainWarnings,isR4Train,addDays as trainAddDays} from './r4-train-rules.mjs';
import {trainLabelForDate} from './r4-train-schedule.mjs';
import {initScreenshotWizard} from './r4-screenshot-wizard.mjs?version=20261229-shared-roster';
import {initConductorSearch} from './r4-conductor-search.mjs';
import {initTrainHistoryChecker} from './r4-train-history-checker.mjs';
import {parseDsCsv,parseDsCsvOutcome,parseDsCsvOpponent,matchDsCsvRows,rankDsCsvMatches,dsCsvReviewState,DS_TEAM_MAX,isDsFriday,latestDsFriday,dsTeamScoreCount,parseDsCsvMatchMetadata} from './r4-ds-csv.mjs?v=20261220-fridays';

(()=>{'use strict';
const $=id=>document.getElementById(id), fmt=n=>Number(n).toLocaleString('en-CA');
const state={data:null,week:'',season:'post-s5',trainStage:15,archiveImports:[],csvQueue:[],candidates:[],dsTeamResults:null};
let csvBusy=false,nextCsvId=0,conductorSearch=null,trainHistoryChecker=null;
const text=(tag,content,cls)=>{const el=document.createElement(tag);if(content!==undefined&&content!==null)el.textContent=String(content);if(cls)el.className=cls;return el};
const dateAdd=(s,days)=>new Date(Date.parse(s+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const serverToday=()=>{const d=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Noronha',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=Object.fromEntries(d.map(x=>[x.type,x.value]));return v.year+'-'+v.month+'-'+v.day};
const monday=d=>dateAdd(d,-(new Date(d+'T00:00:00Z').getUTCDay()+6)%7);
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&!Number.isNaN(Date.parse(d+'T00:00:00Z'));
const normalize=n=>String(n||'').trim().replace(/\s+/g,' ').normalize('NFKC').toLowerCase();
const allMembers=()=>state.data?.members||[];
const members=()=>activeMembers(allMembers());
const aliases=()=>state.data?.aliases||[];
const selectionAliases=()=>activeAliases(allMembers(),aliases());
const byId=id=>allMembers().find(m=>m.id===id);
const memberName=id=>byId(id)?.display_name||'Unknown member';
const setConductorSelection=id=>{$('train-member').value=id;conductorSearch?.sync()};
const departedOn=(id,date)=>!!id&&!!date&&(state.data?.exceptions||[]).some(x=>x.member_id===id&&x.active&&x.scope==='all'&&/^No longer in UTW\b/i.test(x.reason||'')&&x.starts_on<=date&&x.ends_on>=date);
const displayTrainName=raw=>{const alias=aliases().find(a=>normalize(a.alias)===normalize(raw));const canonical=byId(alias?.member_id)?.display_name;return canonical&&normalize(canonical)!==normalize(raw)?canonical+' (formerly '+raw+')':raw;};
const elEmpty=msg=>text('p',msg,'stat-empty');
const setContent=(id,...nodes)=>$(id).replaceChildren(...nodes);
const notice=(message,error=false)=>{const n=$('notice');n.hidden=!message;n.className='stat-notice'+(error?' error':'');n.textContent=message||'';if(message)n.scrollIntoView({block:'nearest'})};
async function post(body,multipart=false){notice('');const r=await fetch('/api/r4-stats',{method:'POST',credentials:'same-origin',headers:multipart?{}:{'Content-Type':'application/json'},body:multipart?body:JSON.stringify(body)});const data=await r.json().catch(()=>({}));if(r.status===401){location.href='/r4-planner';throw Error('R4 sign-in expired')}if(!r.ok)throw Error(data.error||'Could not save the change');return data}
async function action(fn,success){try{await fn();await load();notice(success)}catch(e){notice(e.message,true)}}
const opt=(id,includeBlank=false)=>{const select=$(id),old=select.value;select.replaceChildren();{const o=new Option(id==='train-member'?'Choose conductor':id==='train-vip'?'Choose VIP':includeBlank?'Not recorded':'Choose active member…','');select.append(o)}for(const m of members()){if((id==='train-member'||id==='train-vip')&&(m.archived_at||departedOn(m.id,$('train-date')?.value||serverToday())))continue;select.append(new Option(m.display_name,m.id))}select.value=[...select.options].some(o=>o.value===old)?old:'';if(id==='train-member')conductorSearch?.sync()};
function ranking(metric,period){
 const imp=state.data.imports.find(x=>x.metric===metric&&x.period===period);
 if(!imp)return [];
 const aliasMember=new Map(aliases().map(a=>[a.alias_key,a.member_id]));
 const map=new Map();
 for(const v of state.data.values.filter(v=>v.import_id===imp.id)){
  const id=aliasMember.get(v.alias_key);if(!id)continue;
  const points=Number(v.points);
  if(!map.has(id)||points>map.get(id).points)map.set(id,{id,points,dup:map.has(id)});
  else map.get(id).dup=true;
 }
 return [...map.values()].sort((a,b)=>b.points-a.points||memberName(a.id).localeCompare(memberName(b.id)));
}
function lines(target,rows,limit=10,metric=null){
 const root=$(target);root.replaceChildren();if(!rows.length){root.append(elEmpty('No CSV data for this period yet.'));return}
 rows.slice(0,limit).forEach((r,i)=>{const line=text('div',null,'stat-line');line.append(text('span','#'+(i+1),'stat-rank'));
 const mid=text('div');mid.append(text('strong',memberName(r.id)));if(r.dup)mid.append(text('small','Multiple aliases in one snapshot, highest value used'));if(metric&&scoreFlag(metric,r.points))mid.append(text('small','Below '+(metric==='vs_daily'?'7.2M':'42M'),'stat-vs-low'));line.append(mid,text('span',fmt(r.points),'stat-points'));root.append(line)});
}
function statBox(label,value){const box=text('div',null,'stat-summary');box.append(text('b',value),text('span',label));return box}
function overview(){
 const d=state.data,week=state.week,donations=ranking('donations_weekly',week),vs=ranking('vs_weekly',week);
 const unique=new Set(d.values.map(v=>d.aliases.find(a=>a.alias_key===v.alias_key)?.member_id).filter(Boolean));
 setContent('summary',statBox('Members in directory',fmt(d.members.length)),statBox('Members with saved historical scores',fmt(unique.size)),statBox('DS records this week',fmt(d.ds.length)));
 lines('weekly-vs',vs,10,'vs_weekly');lines('weekly-donations',donations);
 const select=$('daily-date'),old=select.value;select.replaceChildren();for(let i=0;i<7;i++){const v=dateAdd(week,i);select.append(new Option(v,v))}
 select.value=[...select.options].some(o=>o.value===old)?old:serverToday()>=week&&serverToday()<=dateAdd(week,6)?serverToday():week;
 lines('daily-vs',ranking('vs_daily',select.value),20,'vs_daily');
 void refreshDuelOverview(week);
 void refreshDuelBackupStatus();
}
function renderDuelRows(target,rows,limit=10){
 const root=$(target);root.replaceChildren();
 if(!rows.length){root.append(elEmpty('No Alliance Duel results have been uploaded for this week yet.'));return}
 rows.slice(0,limit).forEach((r,i)=>{
  const line=text('div',null,'stat-line');
  line.append(text('span','#'+(i+1),'stat-rank'));
  const mid=text('div');mid.append(text('strong',r.name));
  line.append(mid,text('span',fmt(r.points),'stat-points'));
  root.append(line);
 });
}
function renderDuelDailyCategory(kind,daily){
 const target=kind==='missing'?'duel-missing-list':'duel-under-list';
 const statusId=kind==='missing'?'duel-missing-status':'duel-under-status';
 const root=$(target),status=$(statusId);
 if(!root||!status)return;
 root.replaceChildren();
 if(!daily||!daily.daysUploaded){
  status.textContent='No Alliance Duel daily VS results uploaded for this week yet. Missing scores cannot be determined until a day has data.';
  root.append(elEmpty('No uploaded VS days to compare. Select an earlier week above to view past results.'));
  return;
 }
 if(kind==='missing'){
  status.textContent=fmt(daily.missingEntries)+' unrecorded daily entries across '+daily.daysUploaded+'/6 uploaded VS days ('+fmt(daily.missingMembers)+' different members). Reference: '+fmt(daily.referenceCount)+' players from '+daily.referenceLabel+'.';
 }else{
  status.textContent=fmt(daily.underEntries)+' uploaded daily scores below 7.2M, from '+fmt(daily.underMembers)+' different members. Zero-point uploads count; absent records do not.';
 }
 let expanded=false;
 for(const day of daily.days){
  const rows=kind==='missing'?day.missing:day.under;
  const details=text('details',null,'stat-missing-day');
  const summary=text('summary',null,'stat-missing-summary');
  const label=text('span',null,'stat-missing-label');
  label.append(text('strong','VS Day '+day.dayNumber),text('small',day.date));
  const countLabel=!day.uploaded?'Not uploaded':rows.length?fmt(rows.length)+(kind==='missing'?' missing':' under 7.2M'):(kind==='missing'?'None missing':'All ≥7.2M');
  const countStyle=!day.uploaded?'not-uploaded':rows.length?'has-missing':'all-found';
  summary.append(label,text('span',countLabel,'stat-missing-count '+countStyle));
  details.append(summary);
  if(!day.uploaded){
   details.append(text('p','No Alliance Duel daily scores were uploaded for this day. No member is marked missing or below minimum.','stat-muted stat-missing-message'));
  }else if(!rows.length){
   details.append(text('p',kind==='missing'?'All '+daily.referenceCount+' reference players appear in this day’s upload.':'No uploaded scores below 7,200,000 on this day.','stat-muted stat-missing-message'));
  }else{
   const body=text('div',null,'stat-missing-content');
   if(kind==='missing'){
    body.append(text('p',rows.map(r=>r.name).join(' · '),'stat-missing-names'));
   }else{
    for(const row of rows){
     const line=text('div',null,'stat-line');
     line.append(text('span','!', 'stat-rank'),text('strong',row.name),text('span',fmt(row.points),'stat-points'));
     body.append(line);
    }
   }
   const copy=text('button','Copy names','stat-button stat-missing-copy');
   copy.type='button';
   copy.addEventListener('click',async()=>{
    const content=kind==='missing'?rows.map(r=>r.name).join('\n'):rows.map(r=>r.name+' - '+fmt(r.points)).join('\n');
    try{await navigator.clipboard.writeText(content);copy.textContent='Copied';}catch{notice('Could not copy automatically. You can select the names above.',true)}
   });
   body.append(copy);details.append(body);
   if(!expanded){details.open=true;expanded=true}
  }
  root.append(details);
 }
}
function renderDuelDaily(daily){
 renderDuelDailyCategory('missing',daily);
 renderDuelDailyCategory('under',daily);
}
async function refreshDuelBackupStatus(){
 const status=$('duel-backup-status');
 if(!status)return;
 try{
  const response=await fetch('/api/r4-stats?duel_backup_status=1',{credentials:'same-origin',cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error('Backup status unavailable');
  const last=data.lastRun;
  if(!last){status.textContent='Independent backup: no successful copies recorded yet.';return}
  const time=last.finished_at?new Date(last.finished_at).toLocaleString():'Not finished';
  status.textContent='Independent UTW backup: '+last.status.toUpperCase()+' · Last run '+time+'. '+(last.status==='success'?'Historical scores are saved in your own database.':'Check the backup logs for details.');
 }catch(e){status.textContent='Independent backup status currently unavailable.'}
}
async function refreshDuelOverview(week){
 const status=$('duel-status');
 status.textContent='Checking Alliance Duel scores for week of '+week+'…';
 try{
  const response=await fetch('/api/r4-stats?duel_scores=1&week='+encodeURIComponent(week),{credentials:'same-origin',cache:'no-store'});
  if(response.status===401){location.href='/r4-planner';return}
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Alliance Duel data unavailable');
  if(state.week!==week)return;
  renderDuelRows('weekly-vs',data.vs||[],10);
  renderDuelRows('weekly-donations',data.donations||[],20);
  renderDuelDaily(data.daily);
  setContent('summary',statBox('Members in R4 directory',fmt(members().length)),
   statBox('Missing daily VS entries',fmt(data.daily?.missingEntries||0)),
   statBox('Daily scores under 7.2M',fmt(data.daily?.underEntries||0)));
  status.textContent='Score source: '+(data.source||'Alliance Duel')+' · Week of '+week+'. '+(data.daily?.daysUploaded||0)+'/6 daily VS days available. Select another week or press Refresh to check updated results.';
 }catch(e){
  if(state.week!==week)return;
  status.textContent='Alliance Duel temporarily unavailable ('+e.message+'). Showing previously saved R4 weekly scores where available.';
  for(const id of ['duel-missing-status','duel-under-status'])if($(id))$(id).textContent='Alliance Duel daily scores unavailable.';
  for(const id of ['duel-missing-list','duel-under-list'])if($(id))$(id).replaceChildren(elEmpty('Unable to load daily VS entries from Alliance Duel.'));
 }
}
function showTab(tab){
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 document.querySelectorAll('.stat-tab').forEach(p=>p.hidden=p.id!=='tab-'+tab);
 if(tab==='trains')document.dispatchEvent(new CustomEvent('utw-double-train-activate'));
 document.dispatchEvent(new CustomEvent('r4:tab',{detail:{tab}}));
}
document.addEventListener('r4:select-tab',event=>{const tab=event.detail?.tab;if(document.getElementById('tab-'+tab))showTab(tab)});
function renderMissingVs(){
 const root=$('vs-missing-daily');root.replaceChildren();
 const report=vsMissingDaily(state.data||{},state.week);
 if(!report.reference){
  root.append(elEmpty('No saved member scores this week to use as a reference yet.'));
  return;
 }
 const ref=report.reference;
 root.append(text('p','Reference: '+ref.count+' members in '+ref.label+' ('+ref.period+'). This is the fullest saved result for this week, not a verified alliance roster. Missing names are not zero scores.','stat-muted stat-missing-reference'));
 for(const day of report.days){
  const row=text('details',null,'stat-missing-day');
  const summary=text('summary',null,'stat-missing-summary');
  const label=text('span',null,'stat-missing-label');
  label.append(text('strong',day.label),text('small',day.period));
  const status=!day.hasUpload?'No upload':day.missing.length?day.missing.length+' missing':'None missing';
  summary.append(label,text('span',status,'stat-missing-count'+(!day.hasUpload?' not-uploaded':day.missing.length?' has-missing':' all-found')));
  row.append(summary);
  if(!day.hasUpload){
   row.append(text('p','No daily upload for this date, so individual missing names cannot be confirmed.','stat-muted stat-missing-message'));
  }else if(!day.missing.length){
   row.append(text('p','All '+ref.count+' members in the reference result appear in this upload.','stat-muted stat-missing-message'));
  }else{
   const content=text('div',null,'stat-missing-content');
   content.append(text('p',day.missing.map(m=>m.name).join(' · '),'stat-missing-names'));
   const button=text('button','Copy names','stat-button stat-missing-copy');
   button.type='button';
   button.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(day.missing.map(m=>m.name).join('\n'));button.textContent='Copied names';}
    catch(e){notice('Could not copy names automatically. Select the text above to copy it.',true);}
   });
   content.append(button);row.append(content);
   row.open=day.missing.length<=5;
  }
  root.append(row);
 }
}
function archive(){
 const root=$('vs-weeks');root.replaceChildren();
 const weeks=archivedWeeks(state.archiveImports);
 if(!weeks.length)root.append(elEmpty('No saved VS reports for this season yet. Upload a daily or weekly VS CSV to start an archive.'));
 for(const w of weeks){
  const button=text('button',null,'stat-week-choice'+(w.week===state.week?' selected':''));
  button.type='button';button.setAttribute('aria-pressed',String(w.week===state.week));
  button.append(text('strong','Week of '+w.week),text('small',w.dailyCount+'/6 days · '+(w.hasWeekly?'Weekly total saved':'Weekly total missing')));
  button.addEventListener('click',async()=>{$('week').value=w.week;await load();showTab('vsarchive')});
  root.append(button);
 }
 const results=$('vs-week-results'),expanded=new Set([...results.querySelectorAll('details[open]')].map(x=>x.dataset.slot));
 results.replaceChildren();$('vs-week-title').textContent='Week of '+state.week;
 const slots=vsWeekSlots(state.week,state.data?.imports||[]);
  renderMissingVs();
 for(const slot of slots){
  const details=text('details',null,'stat-vs-slot');details.dataset.slot=slot.metric+'|'+slot.period;
  const summary=text('summary',null,'stat-vs-summary');
  const heading=text('div',null,'stat-vs-name');
  heading.append(text('strong',slot.label),text('small',slot.metric==='vs_daily'?slot.period:'Monday '+slot.period+' to Sunday '+dateAdd(slot.period,6)));
  const info=text('div',null,'stat-vs-status');
  if(!slot.import){
   info.append(text('span','Not recorded','stat-vs-absent'));
   summary.append(heading,info);details.append(summary,text('p','No CSV uploaded for this result. This is missing data, not a failed score.','stat-muted'));
  }else{
   const rows=vsLeaderboard(state.data,slot.metric,slot.period);
   const flagged=rows.filter(x=>x.belowTarget).length;
   info.append(text('span',fmt(rows.length)+' members','stat-vs-members'));
   info.append(text('span',flagged+' below '+(slot.metric==='vs_daily'?'7.2M':'42M'),flagged?'stat-vs-low':'stat-vs-clear'));
   summary.append(heading,info);details.append(summary);
   const content=text('div',null,'stat-vs-detail');
   content.append(text('p','Recorded from '+slot.import.filename+' · '+new Date(slot.import.created_at).toLocaleString()+' · All '+rows.length+' member results','stat-muted'));
   const wrap=text('div',null,'stat-scroll'),table=text('table',null,'stat-table stat-vs-table'),thead=text('thead'),hr=text('tr');
   for(const name of ['Rank','Member','VS score','Target'])hr.append(text('th',name));
   thead.append(hr);table.append(thead);
   const tbody=text('tbody');
   for(const entry of rows){
    const tr=text('tr',null,entry.belowTarget?'stat-vs-under':'');
    tr.append(text('td','#'+entry.rank));
    const member=text('td');member.append(text('strong',entry.name));
    if(entry.duplicate)member.append(text('small','Aliases merged; highest score used','stat-muted'));
    tr.append(member,text('td',fmt(entry.points),'stat-vs-points'));
    const status=text('td');status.append(text('span',entry.belowTarget?'Below target':'Met target',entry.belowTarget?'stat-vs-low':'stat-vs-clear'));
    tr.append(status);tbody.append(tr);
   }
   table.append(tbody);wrap.append(table);content.append(wrap);details.append(content);
  }
  if(expanded.has(details.dataset.slot))details.open=true;
  results.append(details);
 }
}
function imports(){
 const root=$('imports');root.replaceChildren();if(!state.data.imports.length){root.append(elEmpty('No active imports yet.'));return}
 const wrap=text('div',null,'stat-scroll'),table=text('table',null,'stat-table'),head=text('tr');
 ['Metric','Period','Rows','Filename','Saved','Action'].forEach(x=>head.append(text('th',x)));
 const thead=text('thead');thead.append(head);table.append(thead);
 for(const imp of state.data.imports.slice().sort((a,b)=>a.period.localeCompare(b.period))){
  const tr=text('tr');[imp.metric.replaceAll('_',' '),imp.period,imp.row_count,imp.filename,new Date(imp.created_at).toLocaleString()].forEach(v=>tr.append(text('td',v)));const cell=text('td');const remove=text('button','Delete upload','stat-button');remove.type='button';remove.addEventListener('click',()=>{if(confirm('Remove '+imp.filename+' for '+imp.period+'? The owner can undo this in the audit log.'))action(()=>post({action:'delete_import',id:imp.id}),'Import removed and audited.')});cell.append(remove);tr.append(cell);table.append(tr)
 }wrap.append(table);root.append(wrap);
}
function directory(){
 const query=normalize($('member-search').value),root=$('directory'),filter=$('member-status-filter')?.value||'active';root.replaceChildren();
 const filtered=allMembers().filter(m=>{
  const match=normalize(m.display_name).includes(query)||aliases().some(a=>a.member_id===m.id&&normalize(a.alias).includes(query));
  const status=filter==='all'||filter==='active'&&!m.archived_at||filter==='archived'&&m.archived_at&&!m.deleted_at||filter==='deleted'&&m.deleted_at||filter==='train'&&m.train_benched&&!m.archived_at||filter==='leadership'&&m.train_leader&&!m.archived_at;
  return match&&status;
 });
 for(const m of filtered.slice(0,300)){
  const card=text('div',null,'stat-person');card.append(text('b',m.display_name));
  card.append(text('span',aliases().filter(a=>a.member_id===m.id).map(a=>a.alias).join(' · ')||'No nicknames'));
  const tags=[m.deleted_at?'Deleted':m.archived_at?'Archived':'Active',m.train_leader?'R4/5':null,m.train_benched?'Choo Choo Timeout':null,departedOn(m.id,serverToday())?'Former UTW':null].filter(Boolean);
  card.append(text('small',tags.join(' · '),'stat-muted'));
  if(!Object.hasOwn(m,'train_benched')){root.append(card);continue;}
  const tools=text('div',null,'stat-inline');tools.style.flexWrap='wrap';tools.style.gap='6px';
  function control(label,operation,value,confirmText){
   const b=text('button',label,'stat-button');b.type='button';b.onclick=()=>{if(confirmText&&!confirm(confirmText))return;b.disabled=true;void action(()=>post({action:'member_directory_update',member_id:m.id,operation,value}),'Updated '+m.display_name).finally(()=>{b.disabled=false;document.dispatchEvent(new Event('r4:roster-changed'));});};tools.append(b);
  }
  if(m.archived_at)control('Restore','restore');
  else{control('Archive','archive',undefined,'Archive '+m.display_name+'? Their history will be kept.');control(m.train_benched?'Remove Timeout':'Train Timeout','train',!m.train_benched);control(m.train_leader?'Remove R4/5':'Mark R4','r4',!m.train_leader);}
  if(!m.deleted_at)control('Delete','delete',undefined,'Delete '+m.display_name+' from active views? Their historical records will be retained and the member can be restored.');
  if(!m.archived_at){const rank=document.createElement('select');rank.setAttribute('aria-label','In-game rank for '+m.display_name);for(const n of [null,1,2,3,4,5])rank.append(new Option(n?'R'+n:'Rank unknown',n??''));rank.value=m.rank??'';rank.onchange=()=>void action(()=>post({action:'member_directory_update',member_id:m.id,operation:'rank',value:rank.value?Number(rank.value):null}),'Updated rank for '+m.display_name).finally(()=>document.dispatchEvent(new Event('r4:roster-changed')));tools.append(rank);}
  card.append(tools);root.append(card);
 }
 if(!filtered.length)root.append(elEmpty('No matching members.'));
}
function memberFields(){
 for(const id of ['merge-from','merge-to','alias-member','ds-manual-member','train-member','train-vip','exception-member'])opt(id,id==='ds-manual-member'||id==='train-member'||id==='train-vip');
 directory();
}
const dsOutcomeLabel=v=>v==='win'?'Win':v==='loss'?'Loss':'Result not recorded';
const dsOpponentLabel=v=>v?'vs '+v:'Opponent not recorded';
function dsMatchEditor(board,season){
 const wrap=text('div',null,'stat-fields');
 const opponentLabel=text('label','Opponent (server / alliance)'),opponent=document.createElement('input');
 opponent.type='text';opponent.maxLength=120;opponent.placeholder='e.g. 1403 AAPC';opponent.value=board.opponent||'';opponentLabel.append(opponent);
 const resultLabel=text('label','Match result'),result=document.createElement('select');
 for(const [value,label] of [['','Not recorded / keep saved result'],['win','Win'],['loss','Loss']])result.append(new Option(label,value));
 result.value=board.outcome||'';resultLabel.append(result);
 const save=text('button','Save match details','stat-button primary'),status=text('p','','stat-muted');save.type='button';status.setAttribute('role','status');
 save.onclick=async()=>{
  if(season!==state.season){status.textContent='Season changed. Refresh the scoreboard.';return}
  save.disabled=true;status.textContent='Saving…';
  try{
   await post({action:'ds_match_details',season_id:season,event_date:board.event_date,team:board.team,revision:board.revision,opponent:opponent.value.trim(),outcome:result.value||null});
   notice('Saved Team '+board.team.toUpperCase()+' match details. Scores unchanged.');
   await dsTeamBoards();void loadDsArchive();
  }catch(e){status.textContent=e.message;save.disabled=false;}
 };
 wrap.append(opponentLabel,resultLabel,save,status);return wrap;
}
let dsArchiveSequence=0,dsArchiveData=null;
const dsArchiveTime=v=>v?new Date(v).toLocaleString():'Unknown date';
async function loadDsArchive(){
 const root=$('ds-archive-list');if(!root||!state.data)return;
 const seq=++dsArchiveSequence,season=state.season;
 dsArchiveData=null;root.replaceChildren(elEmpty('Loading saved DS history…'));
 $('ds-archive-summary').textContent='';$('ds-archive-activity').replaceChildren();
 try{
  const r=await fetch('/api/r4-stats?ds_history=1&season='+encodeURIComponent(season),{credentials:'same-origin',cache:'no-store'});
  const data=await r.json();if(seq!==dsArchiveSequence||season!==state.season)return;
  if(!r.ok)throw Error(data.error||'DS archive unavailable');
  dsArchiveData=data;renderDsArchive();
 }catch(e){if(seq===dsArchiveSequence)root.replaceChildren(elEmpty(e.message))}
}
function renderDsArchive(){
 if(!dsArchiveData)return;
 const root=$('ds-archive-list'),activity=$('ds-archive-activity');
 const from=$('ds-archive-from').value,to=$('ds-archive-to').value,team=$('ds-archive-team').value,query=normalize($('ds-archive-player').value);
 root.replaceChildren();activity.replaceChildren();
 if(from&&to&&from>to){root.append(elEmpty('From date must be before the to date.'));return}
 const dateMatch=date=>(!from||date>=from)&&(!to||date<=to);
 const playerMatch=id=>!query||normalize(memberName(id)).includes(query)||aliases().some(a=>a.member_id===id&&normalize(a.alias).includes(query));
 const dates=new Map();
 const group=date=>{if(!dates.has(date))dates.set(date,{teams:[]});return dates.get(date)};
 for(const board of dsArchiveData.teams||[])if(dateMatch(board.event_date)&&(!team||board.team===team)&&(!query||board.rows.some(row=>playerMatch(row.member_id))))group(board.event_date).teams.push(board);
 $('ds-archive-summary').textContent=dates.size+' match date'+(dates.size===1?'':'s')+(query?' matching player search':'')+' · selected season';
 for(const [date,record] of [...dates].sort((a,b)=>b[0].localeCompare(a[0]))){
  const card=text('article',null,'stat-card');card.append(text('h3',date));
  for(const key of ['a','b']){
   if(team&&team!==key)continue;
   const board=record.teams.find(t=>t.team===key);
   if(!board){if(!query)card.append(text('p','Team '+key.toUpperCase()+': not uploaded','stat-muted'));continue}
   const ranked=[...board.rows].sort((a,b)=>Number(b.points)-Number(a.points));
   const detail=text('details');detail.open=!!query;
   detail.append(text('summary','Team '+key.toUpperCase()+' · '+dsOutcomeLabel(board.outcome)+' · '+dsOpponentLabel(board.opponent)+' · '+ranked.length+' scored members'+(!ranked.length?' (cleared)':'')));
   detail.append(text('p','Last updated by '+board.updated_by+' · '+dsArchiveTime(board.updated_at)+' · revision '+board.revision,'stat-muted'));
   ranked.forEach((row,index)=>{if(!playerMatch(row.member_id))return;const line=text('div',null,'stat-row');line.append(text('strong','#'+(index+1)+' '+memberName(row.member_id)),text('span',fmt(row.points)+' pts','stat-muted'));detail.append(line)});
   const download=text('button','Download Team '+key.toUpperCase()+' CSV','stat-button');
   download.type='button';download.onclick=()=>{
    const csv=[['date','team','member_name','points','outcome','opponent'],...ranked.map(row=>[date,key.toUpperCase(),memberName(row.member_id),row.points,board.outcome||'',board.opponent||''])].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='utw-ds-team-'+key+'-'+date+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
   };
   const edit=text('button','View / edit Team '+key.toUpperCase(),'stat-button');edit.type='button';edit.onclick=()=>{$('ds-date').value=date;$('ds-manual-team').value=key;void dsTeamBoards();document.dispatchEvent(new CustomEvent('r4:focus',{detail:{focus:'ds-scores'}}));$('ds-team-boards').scrollIntoView({block:'start',behavior:'smooth'})};
   detail.append(dsMatchEditor(board,state.season),download,edit);card.append(detail);
  }
  root.append(card);
 }
 if(!dates.size)root.append(elEmpty('No saved DS matches found for these filters.'));
 const changes=(dsArchiveData.changes||[]).filter(c=>dateMatch(c.event_date)&&(!team||c.team===team)&&(!query||dates.has(c.event_date)&&dates.get(c.event_date).teams.some(t=>t.team===c.team)));
 for(const c of changes){const row=text('div',null,'stat-row');row.append(text('strong',c.event_date+' · Team '+c.team.toUpperCase()+' · '+c.action+(c.after_outcome?' · '+dsOutcomeLabel(c.after_outcome):'')+(c.action==='match_details'||c.after_opponent?' · '+dsOpponentLabel(c.after_opponent):'')),text('small',c.actor+' · '+dsArchiveTime(c.created_at),'stat-muted'));activity.append(row)}
 if(!changes.length)activity.append(elEmpty('No matching team edit activity.'));
}
let dsBoardSequence=0;
async function dsTeamBoards(){
 const root=$('ds-team-boards');if(!root||!state.data)return;
 const date=$('ds-date').value,seq=++dsBoardSequence;
 if(!isDsFriday(date)||date>serverToday()){root.replaceChildren(elEmpty('Choose a Friday match date, no later than today.'));return}
 root.replaceChildren(text('p','Loading DS Team A and Team B…','stat-muted'));
 try{
  const q=new URLSearchParams({ds_teams:'1',date,season:state.season});
  const r=await fetch('/api/r4-stats?'+q,{credentials:'same-origin',cache:'no-store'});
  const data=await r.json();if(seq!==dsBoardSequence)return;
  if(!r.ok)throw Error(data.error||'Team standings unavailable');
  root.replaceChildren();state.dsTeamResults=data;
  for(const team of ['a','b']){
   const saved=(data.teams||[]).find(x=>x.team===team);
   const card=text('article',null,'stat-card ds-team-card');
   card.append(text('h3','Team '+team.toUpperCase()+' · '+dsOutcomeLabel(saved?.outcome)+' · '+dsOpponentLabel(saved?.opponent)+' · '+(saved?.rows?.length||0)+' scored members'));
   if(saved){
    card.append(text('p','Updated by '+saved.updated_by+' · Revision '+saved.revision,'stat-muted'),dsMatchEditor(saved,state.season));
    const ranked=[...saved.rows].sort((a,b)=>Number(b.points)-Number(a.points));
    for(const [i,v] of ranked.slice(0,30).entries()){
     const row=text('div',null,'stat-row');
     row.append(text('strong','#'+(i+1)+' '+memberName(v.member_id)),text('span',fmt(v.points)+' pts','stat-muted'));
     card.append(row);
    }
    if(ranked.length>30)card.append(text('p','Showing first 30 of '+ranked.length+'.','stat-muted'));
   }else card.append(text('p','No reviewed scoreboard uploaded for this team and date.','stat-muted'));
   if(saved){
    const download=text('button','Download Team '+team.toUpperCase()+' CSV','stat-button');
    download.type='button';
    download.onclick=()=>{
     const csv=[['date','team','member_name','points','outcome','opponent'],...[...saved.rows].sort((a,b)=>Number(b.points)-Number(a.points))
       .map(x=>[saved.event_date,team.toUpperCase(),memberName(x.member_id),x.points,saved.outcome||'',saved.opponent||''])]
      .map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
     const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
     const link=document.createElement('a');link.href=url;link.download='utw-ds-team-'+team+'-'+saved.event_date+'.csv';
     document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    };
    card.append(download);
    if(saved.rows?.length){
     const clear=text('button','Clear Team '+team.toUpperCase()+' results','stat-button');
     clear.type='button';clear.onclick=async()=>{
      if(!confirm('Clear all DS Team '+team.toUpperCase()+' scores for '+date+'? This keeps the audit history and does not alter the other team.'))return;
      try{
       await post({action:'ds_team_clear',season_id:state.season,event_date:date,team,revision:saved.revision});
       await dsTeamBoards();void loadDsArchive();void candidates();
       notice('Team '+team.toUpperCase()+' scores cleared. Historical edits remain in the audit log.');
      }catch(e){notice(e.message,true)}
     };
     card.append(clear);
    }
   }
   const button=text('button','Upload Team '+team.toUpperCase()+' screenshots','stat-button');
   button.type='button';button.onclick=()=>openDsTeamScanner(team);
   const csv=text('button','Upload Team '+team.toUpperCase()+' CSV','stat-button primary');csv.type='button';csv.onclick=()=>openDsTeamCsv(team,date);card.append(csv,button);root.append(card);
  }
  if(data.changes?.length)root.append(text('p','Recent edits: '+data.changes.slice(0,5).map(x=>'Team '+x.team.toUpperCase()+' '+x.action+' by '+x.actor).join(' · '),'stat-muted'));
 }catch(e){if(seq===dsBoardSequence)root.replaceChildren(elEmpty(e.message))}
}
const parseDsScore=raw=>{
 const match=String(raw||'').trim().replaceAll(',','').replace(/\s+/g,'').match(/^(\d+(?:\.\d+)?)([kmb])?$/i);
 if(!match)return null;
 const n=Number(match[1])*({k:1e3,m:1e6,b:1e9}[String(match[2]||'').toLowerCase()]||1);
 return Number.isSafeInteger(n)&&n>=0?n:null;
};
const dsCsvState={a:{sequence:0,busy:false},b:{sequence:0,busy:false}};
const dsCsvEl=(team,field)=>$('ds-csv-'+field+'-'+team);
const dsCsvStatus=(team,message,error=false)=>{const e=dsCsvEl(team,'status');e.textContent=message;e.className=error?'stat-flag blocked':'stat-muted'};
function resetDsCsv(team){dsCsvState[team].sequence++;dsCsvEl(team,'review').replaceChildren();dsCsvStatus(team,'')}
function dsCsvTarget(team){return {season:state.season,date:dsCsvEl(team,'date').value,team,mode:dsCsvEl(team,'mode').value,outcome:dsCsvEl(team,'outcome').value,opponent:dsCsvEl(team,'opponent').value.trim()}}
const dsCsvTargetKey=t=>JSON.stringify(t);
async function previewDsCsv(team){
 const upload=dsCsvState[team];if(upload.busy)return;
 resetDsCsv(team);const seq=upload.sequence,file=dsCsvEl(team,'file').files?.[0];let target=dsCsvTarget(team);
 if(!state.data||!file){dsCsvStatus(team,'Choose a Team '+team.toUpperCase()+' CSV file.',true);return}
 if(file.size>200000){dsCsvStatus(team,'CSV must be under 200 KB.',true);return}
 upload.busy=true;dsCsvEl(team,'preview').disabled=true;
 try{
  const raw=await file.text();
  if(seq!==upload.sequence||dsCsvTargetKey(target)!==dsCsvTargetKey(dsCsvTarget(team)))return;
  const meta=parseDsCsvMatchMetadata(raw);
  if(meta.team&&meta.team!==team)throw Error('This is Team '+meta.team.toUpperCase()+' CSV. Use the separate Team '+meta.team.toUpperCase()+' uploader.');
  if(meta.date){dsCsvEl(team,'date').value=meta.date;target=dsCsvTarget(team)}
  if(!isDsFriday(target.date)||target.date>serverToday())throw Error('DS results must use a Friday match date, no later than today.');
  const rows=parseDsCsv(raw),csvOutcome=parseDsCsvOutcome(raw),csvOpponent=parseDsCsvOpponent(raw);
  const params=new URLSearchParams({ds_teams:'1',date:target.date,season:target.season});
  const response=await fetch('/api/r4-stats?'+params,{credentials:'same-origin',cache:'no-store'});
  const prior=await response.json();if(!response.ok)throw Error(prior.error||'Could not check saved team results');
  if(seq!==upload.sequence||dsCsvTargetKey(target)!==dsCsvTargetKey(dsCsvTarget(team)))return;
  const saved=(prior.teams||[]).find(t=>t.team===team);
  const otherIds=new Set(((prior.teams||[]).find(t=>t.team!==team)?.rows||[]).map(r=>r.member_id));
  const outcome=target.outcome||saved?.outcome||csvOutcome||null,opponent=target.opponent||saved?.opponent||csvOpponent||null;
  const roster=members(),mapped=matchDsCsvRows(rows,roster,aliases());
  const root=dsCsvEl(team,'review');
  root.append(text('h3','Review '+rows.length+' players · Team '+target.team.toUpperCase()+' · '+target.date),
   text('p','Season: '+$('season').selectedOptions[0]?.textContent+' · '+(target.mode==='replace'?'REPLACE entire team scoreboard':'Add / update scores')+' · '+(saved?.rows?.length||0)+' existing scores · '+dsOutcomeLabel(outcome||saved?.outcome)+' · '+dsOpponentLabel(opponent||saved?.opponent),'stat-muted'));
  if(csvOutcome&&csvOutcome!==outcome)root.append(text('p','CSV says '+dsOutcomeLabel(csvOutcome)+'. Using the '+(target.outcome?'entered':'saved')+' result: '+dsOutcomeLabel(outcome)+'.','stat-muted'));
  if(csvOpponent&&normalize(csvOpponent)!==normalize(opponent))root.append(text('p','CSV opponent: '+csvOpponent+'. Using the '+(target.opponent?'entered':'saved')+' opponent: '+opponent+'.','stat-muted'));
  const review=text('div',null,'ds-csv-match-review');
  root.append(review);
  const save=text('button','Save Team '+team.toUpperCase()+' CSV','stat-button primary');save.type='button';
  const check=()=>{
   const result=dsCsvReviewState(mapped);
   const total=dsTeamScoreCount(saved?.rows||[],mapped,target.mode),over=total>DS_TEAM_MAX;
   const overlap=mapped.filter(row=>otherIds.has(row.memberId));
   save.disabled=upload.busy||result.issues.length>0||over||overlap.length>0;
   dsCsvStatus(team,result.matched.length+' of '+mapped.length+' automatically matched or resolved'+(result.issues.length?' · '+result.unmatched+' unmatched · '+result.duplicates+' duplicate rows. Resolve the red entries before saving.':'. '+total+' / '+DS_TEAM_MAX+' team players.')+(over?' Too many players. Select Replace if this is a full scoreboard.':'')+(overlap.length?' Already on the other team: '+overlap.map(r=>r.name).join(', ')+'. Correct the team assignment first.':''),!!(result.issues.length||over||overlap.length));
   review.replaceChildren();
   if(result.issues.length){
    review.append(text('h3','Needs attention ('+result.issues.length+')'));
    for(const {index,reason} of result.issues){
     const row=mapped[index],line=text('div',null,'ds-csv-issue');
     const label=text('label',row.name+' · '+fmt(row.points)+' points');
     const select=document.createElement('select');select.setAttribute('aria-label','Match '+row.name);
     select.append(new Option('Choose correct member…',''));
     for(const m of rankDsCsvMatches(row.name,roster,aliases()))select.append(new Option(m.name,m.id));
     select.value=row.memberId||'';
     select.onchange=()=>{row.memberId=select.value||null;row.matchType=select.value?'confirmed':'unmatched';check()};
     label.append(select);line.append(text('span',reason,'stat-flag blocked'),label);
     if(!row.memberId){
      const add=text('button','Add new member','stat-button');add.type='button';
      add.onclick=async()=>{
       if(upload.busy||!confirm('Add '+row.name+' as a new active UTW member? Choose the existing member instead if this is a nickname.'))return;
       upload.busy=true;check();
       try{
        const created=await post({action:'create_members',members:[{name:row.name,aliases:[]}]});
        const member=created.members[0];state.data.members.push(member);roster.push(member);
        row.memberId=member.id;row.matchType='confirmed';
       }catch(e){upload.busy=false;check();dsCsvStatus(team,e.message,true);return}
       upload.busy=false;check();
      };line.append(add);
     }
     review.append(line);
    }
   }
   if(result.matched.length){
    const details=text('details',null,'ds-csv-matched');
    details.append(text('summary','View '+result.matched.length+' matched scores'));
    for(const index of result.matched){
     const row=mapped[index],line=text('div',null,'stat-row');
     const canonical=roster.find(m=>m.id===row.memberId)?.display_name||row.name;
     const name=text('div');name.append(text('strong',canonical));
     if(row.name!==canonical)name.append(text('small','CSV: '+row.name,'stat-muted'));
     const change=text('button','Change match','stat-button');change.type='button';
     change.setAttribute('aria-label','Change match for '+row.name);
     change.onclick=()=>{row.memberId=null;row.matchType='unmatched';check()};
     line.append(name,text('span',fmt(row.points)+' pts','stat-muted'),change);details.append(line);
    }
    review.append(details);
   }
  };
  save.onclick=async()=>{
   if(upload.busy||seq!==upload.sequence||dsCsvTargetKey(target)!==dsCsvTargetKey(dsCsvTarget(team)))return;
   const ids=mapped.map(row=>row.memberId);if(dsCsvReviewState(mapped).issues.length||dsTeamScoreCount(saved?.rows||[],mapped,target.mode)>DS_TEAM_MAX||ids.some(id=>otherIds.has(id)))return;
   const currentRoster=members();
   const payload=ids.map((id,i)=>({name:currentRoster.find(m=>m.id===id)?.display_name,points:rows[i].points}));
   if(payload.some(r=>!r.name)){dsCsvStatus(team,'Member roster changed. Review the file again.',true);return}
   if(!confirm((target.mode==='replace'?'Replace the entire scoreboard with ':'Add or update ')+rows.length+' scores for Team '+target.team.toUpperCase()+' on '+target.date+'?'))return;
   upload.busy=true;save.disabled=true;dsCsvEl(team,'preview').disabled=true;
   try{
    await post({action:'ds_team',season_id:target.season,event_date:target.date,team:target.team,mode:target.mode,revision:saved?.revision??0,rows:payload,outcome,opponent});
    dsCsvEl(team,'file').value='';dsCsvEl(team,'opponent').value='';resetDsCsv(team);$('ds-date').value=target.date;
    await dsTeamBoards();void loadDsArchive();void candidates();
    dsCsvStatus(team,'Saved '+rows.length+' scores for Team '+target.team.toUpperCase()+' · '+target.date+'.');
   }catch(e){dsCsvStatus(team,e.message+' Review the CSV again before retrying.',true);save.disabled=true}
   finally{upload.busy=false;dsCsvEl(team,'preview').disabled=false}
  };
  root.append(save);upload.busy=false;check();
 }catch(e){if(seq===upload.sequence)dsCsvStatus(team,e.message,true)}
 finally{upload.busy=false;dsCsvEl(team,'preview').disabled=false}
}
function downloadDsCsvTemplate(){
 const url=URL.createObjectURL(new Blob(['date,team,member_name,points,outcome,opponent\r\n'],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='utw-ds-results-template.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function saveManualDsTeam(){
 const date=$('ds-date').value,team=$('ds-manual-team').value,id=$('ds-manual-member').value;
 const points=parseDsScore($('ds-manual-points').value);
 if(!isDsFriday(date)||date>serverToday()||!id||points===null){notice('Choose a Friday DS date, member and valid score (e.g. 12.5M).',true);return}
 const m=byId(id);if(!m){notice('Member not found.',true);return}
 try{
  const q=new URLSearchParams({ds_teams:'1',date,season:state.season});
  const response=await fetch('/api/r4-stats?'+q,{credentials:'same-origin',cache:'no-store'});
  const latest=await response.json();
  if(!response.ok)throw Error(latest.error||'Could not read current DS team');
  const current=(latest.teams||[]).find(x=>x.team===team);
  if(dsTeamScoreCount(current?.rows||[],[{memberId:id}])>DS_TEAM_MAX)throw Error('Team '+team.toUpperCase()+' already has 30 players. Update an existing player or replace the scoreboard.');
  await post({action:'ds_team',season_id:state.season,event_date:date,team,
   mode:'append',revision:current?.revision??0,rows:[{name:m.display_name,points}]});
  $('ds-manual-points').value='';
  await dsTeamBoards();void loadDsArchive();void candidates();
  notice('Saved '+m.display_name+' on DS Team '+team.toUpperCase()+' with '+fmt(points)+' points.');
 }catch(e){notice(e.message,true)}
}
function openDsTeamCsv(team,date){
 if(!['a','b'].includes(team))return;showTab('ds');
 if(isDsFriday(date)){dsCsvEl(team,'date').value=date;resetDsCsv(team)}
 // The workspace hides sibling DS cards; reveal the upload view before focusing its file input.
 document.dispatchEvent(new CustomEvent('r4:focus',{detail:{focus:'ds-upload'}}));
 const file=dsCsvEl(team,'file');
 $('ds-csv-team-'+team).scrollIntoView({block:'start',behavior:'smooth'});
 if(file.disabled||file.getAttribute('aria-disabled')==='true')return;
 file.focus({preventScroll:true});
 file.click();
}
function openDsTeamScanner(team){
 showTab('scanner');
 const type=$('ocr-type');if(!type)return;
 type.value='ds_team_'+team;type.dispatchEvent(new Event('change'));
 $('ocr-date').value=isDsFriday($('ds-date').value)?$('ds-date').value:latestDsFriday(serverToday());
 $('ocr-progress').textContent='Scan DS Team '+team.toUpperCase()+' rankings for '+$('ocr-date').value+'.';
}
const activeException=(id,source,date)=>state.data.exceptions.filter(x=>x.active&&x.member_id===id&&x.starts_on<=date&&x.ends_on>=date&&(x.scope==='all'||x.scope===source));
const recentAwards=(id,date,source,slot)=>state.data.awards.filter(x=>(x.member_id===id||x.vip_member_id===id)&&x.train_date<=date&&x.train_date>=dateAdd(date,-7)&&isR4Train(x)===isR4Train({source,slot}));
function inferTrainMode(label,savedSource=''){
 const v=String(label||'').toLowerCase();
 if(/^no vs train/.test(v))return 'manual';
 if(/no train for a while|never had|r4 vote/.test(v))return 'never';
 if(/top donat|donation/.test(v))return 'donations';
 if(/ds mvp|desert storm|event mvp|event top 2/.test(v))return 'ds';
 if(/\bvs\b|vs mvp|vs top|alliance star/.test(v))return 'vs';
 if(/^r4\s/i.test(v)||/^r5\s/i.test(v))return 'r4';
 return ['r4','ds','donations','vs'].includes(savedSource)?savedSource:'manual';
}
function nextRankedVip(advice,conductorId){
 const conductor=(advice?.candidates||[]).find(x=>x.id===conductorId);
 if(!advice?.scoreRanked||!conductor)return null;
 return (advice.vipCandidates||[]).find(x=>x.eligible&&x.id!==conductorId&&x.scoreRank>conductor.place)||null;
}
// Weekly VIP deferrals are operator/browser preferences, not train records.
const weeklyVipSkips=new Map();
function vipSkipSet(date){
 const key='utw-train-vip-skip:'+monday(date);
 if(!weeklyVipSkips.has(key)){
  let ids=[];
  try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))ids=saved.filter(x=>typeof x==='string')}catch{}
  weeklyVipSkips.set(key,new Set(ids));
 }
 return {key,ids:weeklyVipSkips.get(key)};
}
function saveVipSkipSet(key,ids){
 try{localStorage.setItem(key,JSON.stringify([...ids]))}catch{}
}
function showVipAdvice(advice,{autoSelect=false}={}){
 const root=$('vip-candidates'),pair=$('train-pair-suggestion');
 root.replaceChildren();pair.replaceChildren();
 if(!advice)return;
 const ranked=!!advice.scoreRanked,selectedDriver=$('train-member').value;
 const driver=advice.candidates?.find(x=>x.id===selectedDriver)||(!selectedDriver?advice.recommended:null);
 const suggestedVip=ranked?nextRankedVip(advice,driver?.id):null;
 if(autoSelect&&ranked)$('train-vip').value=suggestedVip?.id||'';
 if(ranked){
  const card=text('div',null,'train-pair-card');
  card.append(text('strong','Suggested pair from '+(advice.mode==='vs'?'weekly VS scores':'weekly donations'),'train-pair-heading'));
  if(driver){
   card.append(text('p','Conductor: #'+driver.place+' '+driver.name+' · '+fmt(driver.points)+' points','train-pair-line'));
   card.append(text('p',suggestedVip?'VIP: #'+suggestedVip.scoreRank+' '+suggestedVip.name+' · '+fmt(suggestedVip.points)+' points':
    'VIP: No eligible lower-ranked member found. Review the saved VIP history.','train-pair-line'));
  }else card.append(text('p','No eligible conductor found in the saved weekly ranking.','train-pair-line'));
  if(advice.sameDate?.length)card.append(text('p','A train is already saved on this date. Suggestions do not overwrite it.','stat-muted'));
  pair.append(card);
 }
 const fresh=advice.vipMode==='stage'&&advice.mode!=='vs';
 const canSkip=advice.mode==='never'&&validDate(advice.date);
 const all=advice.vipCandidates||[];
 const skipped=canSkip?vipSkipSet(advice.date):null;
 const pool=canSkip?all.filter(v=>!skipped.ids.has(v.id)):all;
 const limit=canSkip?35:25;
 root.append(text('p',ranked?
  'VIP follows the next highest eligible '+(advice.mode==='vs'?'VS':'donation')+
   ' score below the conductor. No repeat VIP in the same week. '+(advice.vipEligibleCount||0)+' eligible.':
  (fresh?'VIPs with no VIP turn in Stage '+advice.stage:
   'VIPs who have not ridden this Monday-to-Sunday week')+
   ' · '+(advice.vipEligibleCount||0)+' eligible. Ranked by longest time since their last VIP turn, then archived VS appearances instead of alphabetical order.','stat-muted'));
 if(canSkip){
  root.append(text('p','Skip for this week hides a VIP suggestion on this browser only. It does not record a train or affect conductor eligibility. Skips reset for the next Monday-to-Sunday server week.','stat-muted'));
  const deferred=all.filter(v=>skipped.ids.has(v.id));
  if(deferred.length){
   const panel=text('details');panel.append(text('summary','Skipped this week ('+deferred.length+')'));
   for(const v of deferred){
    const row=text('div',null,'stat-candidate'),restore=text('button','Restore','stat-button');
    restore.type='button';restore.onclick=()=>{skipped.ids.delete(v.id);saveVipSkipSet(skipped.key,skipped.ids);showVipAdvice(advice);};
    row.append(text('span',v.name),restore);panel.append(row);
   }
   root.append(panel);
  }
 }
 for(const v of pool.slice(0,limit)){
  const samePerson=v.id===selectedDriver;
  const highlighted=ranked&&suggestedVip?.id===v.id;
  const row=text('div',null,'stat-candidate'+(v.eligible&&!samePerson?' train-vip-eligible':'')+(highlighted?' train-advice-favorite':''));
  const info=text('div');info.append(text('strong','#'+v.place+' '+v.name));
  if(ranked&&v.points!==null)info.append(text('div',fmt(v.points)+' '+(advice.mode==='vs'?'VS points':'donations'),'stat-muted'));
  if(highlighted)info.append(text('div','Suggested VIP · next eligible ranked score','train-advice-recommended'));
  for(const note of v.notes||[])info.append(text('div',note,'stat-muted'));
  for(const reason of v.reasons||[])info.append(text('div','Skipped: '+reason,'stat-flag blocked'));
  if(samePerson)info.append(text('div','Already selected as conductor','stat-flag blocked'));
  const button=text('button',v.r4DonationBlocked?'R4 not eligible':v.eligible?'Choose VIP':'Override VIP','stat-button');
  button.type='button';button.disabled=samePerson||!!v.r4DonationBlocked;
  button.addEventListener('click',()=>{
   $('train-vip').value=v.id;
   if(!v.eligible&&v.reasons?.length)$('train-reason').value=('VIP override: '+v.reasons.join('; ')).slice(0,480);
   eligibilityWarnings();
  });
  row.append(info);
  if(canSkip){
   const actions=text('div');actions.style.display='flex';actions.style.flexDirection='column';actions.style.gap='6px';actions.append(button);
   const skip=text('button','Skip this week','stat-button');skip.type='button';
   skip.onclick=()=>{
    skipped.ids.add(v.id);saveVipSkipSet(skipped.key,skipped.ids);
    if($('train-vip').value===v.id){$('train-vip').value='';eligibilityWarnings();}
    showVipAdvice(advice);
   };
   actions.append(skip);row.append(actions);
  }else row.append(button);
  root.append(row);
 }
 if(pool.length>limit)root.append(text('p','Showing the first '+limit+' suggestions. '+(canSkip?'Skip a name to bring the next one into view. ':'')+'You can still pick any member from Selected VIP above.','stat-muted'));
}
function showDsTeamAdvice(advice){
 const root=$('train-ds-teams');root.replaceChildren();
 root.hidden=advice?.mode!=='ds';
 if(root.hidden)return;
 for(const info of advice.teamRecommendations||[]){
  const selected=info.team===$('train-ds-team').value;
  const card=text('div',null,'train-pair-card ds-team-advice');
  card.append(text('strong','TEAM '+info.team.toUpperCase()+(selected?' · SELECTED':''),'train-pair-heading'));
  if(info.recommended){
   card.append(text('p','#'+info.recommended.place+' '+info.recommended.name+' · '+fmt(info.recommended.points)+' pts','train-pair-line'));
   card.append(text('small','Highest eligible scorer from Team '+info.team.toUpperCase(),'stat-muted'));
  }else card.append(text('p',info.uploaded?'No eligible team conductor. Check saved exceptions and Stage limits.':'No reviewed team scoreboard yet.','stat-muted'));
  if(info.skipped?.length)card.append(text('small','Skipped: '+info.skipped.map(x=>'#'+x.place+' '+x.name+' ('+x.reasons.join('; ')+')').join(' · '),'stat-muted'));
  const button=text('button',selected?'Viewing Team '+info.team.toUpperCase():'View Team '+info.team.toUpperCase(),'stat-button');
  button.type='button';button.disabled=selected;
  button.onclick=()=>{$('train-ds-team').value=info.team;updateDsTrainSlot();setConductorSelection('');void candidates()};
  card.append(button);root.append(card);
 }
}
function updateDsTrainSlot(){
 if($('train-source').value!=='ds')return;
 const slot=$('train-slot'),label='DS Team '+$('train-ds-team').value.toUpperCase();
 if(!slot.value||/^(?:Train \d+|DS Team [AB])$/i.test(slot.value.trim()))slot.value=label;
 else if(/^DS Team [AB] · /.test(slot.value))slot.value=slot.value.replace(/^DS Team [AB] /,label+' ');
}
async function candidates(){
 const root=$('candidates'),vipRoot=$('vip-candidates'),date=$('train-date').value,
  mode=$('train-source').value,slot=$('train-slot').value,vipMode=$('train-vip-mode').value;
 $('train-donations-source').hidden=mode!=='vs'&&mode!=='donations';
 $('train-ds-team-wrap').hidden=mode!=='ds';
 if(mode!=='ds')$('train-ds-teams').hidden=true;
 const requestId=(state.adviceRequest||0)+1;state.adviceRequest=requestId;state.advice=null;
 root.replaceChildren();vipRoot.replaceChildren();
 if(!validDate(date)){root.append(elEmpty('Select a valid train date for recommendations.'));return}
 if(mode==='manual')root.append(elEmpty('Manual conductor choice: select a conductor, then choose a VIP below.'));
 else root.append(text('p','Checking saved train history and scores…','stat-muted'));
 vipRoot.append(text('p','Checking VIP history…','stat-muted'));
 try{
  const query=new URLSearchParams({train_advice:'1',date,mode,slot,vip_mode:vipMode,season:state.season,ds_team:$('train-ds-team').value});
  const response=await fetch('/api/r4-stats?'+query.toString(),{credentials:'same-origin',cache:'no-store'});
  const advice=await response.json();
  if(requestId!==state.adviceRequest)return;
  if(response.status===401){location.href='/r4-planner';return}
  if(!response.ok)throw Error(advice.error||'Recommendations unavailable');
  state.advice=advice;root.replaceChildren();showDsTeamAdvice(advice);
  root.append(text('p',advice.context,'stat-muted'));
   if(advice.excludedDepartedCount)root.append(text('p','Former UTW members are excluded from new recommendations. Their historical train entries are still kept.','stat-muted'));
   if(mode==='donations')root.append(text('p','Top Donation trains exclude the 11 confirmed UTW R4/R5 members. The roster is matched by member record, not login accounts or nickname spelling.','stat-muted'));
  if(advice.sameDate?.length)root.append(text('p','Already saved for this date: '+advice.sameDate.map(x=>x.driver+' (VIP: '+x.vip+')').join(' / ')+'. Use Edit above to change an existing assignment.','stat-flag'));
  if(advice.substitution)root.append(text('p',advice.substitution,'train-advice-substitution'));
  if(advice.hostProposed)root.append(text('p','Stage 16 R4 rotation proposal, not a confirmed assignment. Verify with the R4 team.','stat-muted'));
  if(mode!=='manual'&&!advice.candidates?.length)root.append(elEmpty('No valid conductor ranking for this date yet. Upload the matching VS / donation / DS results, or select a conductor manually.'));
  for(const v of advice.candidates||[]){
   const row=text('div',null,'stat-candidate'+(v.eligible&&advice.recommended?.id===v.id?' train-advice-favorite':''));
   const info=text('div');info.append(text('strong','#'+v.place+' '+v.name));
   if(v.points!==null&&v.points!==undefined)info.append(text('div',fmt(v.points)+' points','stat-muted'));
   if(v.eligible&&advice.recommended?.id===v.id)info.append(text('div','Recommended pending R4 checks','train-advice-recommended'));
   for(const reason of v.reasons||[])info.append(text('div','Skipped: '+reason,'stat-flag blocked'));
   for(const note of v.notes||[])info.append(text('div',note,'stat-muted'));
   const button=text('button',v.r4DonationBlocked?'R4 not eligible':v.eligible?'Choose':'Override','stat-button');button.type='button';button.disabled=!!v.r4DonationBlocked;
   button.addEventListener('click',()=>{
    setConductorSelection(v.id);
    if(!v.eligible&&v.reasons?.length)$('train-reason').value=('Manual override: '+v.reasons.join('; ')).slice(0,480);
    else if(advice.recommended?.id===v.id&&advice.substitution&&!$('train-reason').value.trim())$('train-reason').value=advice.substitution.slice(0,480);
    showVipAdvice(advice,{autoSelect:advice.scoreRanked});eligibilityWarnings();
   });
   row.append(info,button);root.append(row);
  }
  root.append(text('p',advice.limitations,'stat-muted'));
  if(advice.recommended&&!advice.sameDate?.length){
   if(mode==='r4')setConductorSelection(advice.recommended.id);
   if(advice.scoreRanked)setConductorSelection(advice.recommended.id);
  }
  showVipAdvice(advice,{autoSelect:!!advice.scoreRanked&&!advice.sameDate?.length});eligibilityWarnings();
 }catch(e){
  if(requestId===state.adviceRequest){
   root.replaceChildren(elEmpty(e.message||'Could not check train history'));
   vipRoot.replaceChildren(elEmpty('VIP history unavailable. Check records before picking a passenger.'));
  }
 }
}
function exceptionList(){
 const root=$('exceptions');root.replaceChildren();const active=state.data.exceptions.filter(x=>x.active).sort((a,b)=>b.starts_on.localeCompare(a.starts_on));
 if(!active.length){root.append(elEmpty('No active exceptions.'));return}
 for(const x of active){const line=text('div',null,'stat-row');
  line.append(text('strong',memberName(x.member_id)+' · '+x.scope.toUpperCase()),text('p',x.starts_on+' to '+x.ends_on+' · '+x.reason,'stat-muted'));
  const button=text('button','Clear exception','stat-button');button.addEventListener('click',()=>{if(confirm('Clear this exception?'))action(()=>post({action:'clear_exception',id:x.id}),'Exception cleared.')});
  line.append(button);root.append(line);
 }
}


const trainLabel=['Top donation','DS MVP','R4 vote / participation','R4 choice','Roulette / R5 choice','R4 choice','VS MVP'];
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
// A small set of recognizable historical aliases makes the original spreadsheet
// comparable to renamed current members. Ambiguous names remain distinct.
const knownLegacyNames={
 'ganoosh':'gan00sh','devi':'đevi','neoo':'mynameisneoo',
 'frost':'frost','crum':'crum','rylis':'rylispro',
 'savvy':'savvyvandromee','xgamer':'xgamer20',
 'subzero':'subz3ro','izard':'iz4rd','leo':'leonob',
 'hippie':'tragicallyhippie','mo':'movich mo',
 'seabeast':'seabeast from wren','mxk':'mxk',
 'silentkiller':'silentkiller90z','sochwi':'sochwi당취평',
 'barber':'barber 이발사','minimum':'mininimum ᓚᘏᗢ',
 'gb':'mfkn gb','king todd0':'king toddo',
 'smotpoker':'commander smotpoker'
};
function legacyKey(value){
 const canonical=text=>normalize(text).normalize('NFKD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[Øø]/g,'o');
 const k=canonical(value),alias=aliases().find(a=>canonical(a.alias)===k||canonical(a.alias_key)===k);
 // Treat historical conductor and VIP names as the same member after a confirmed nickname link.
 const linked=alias?byId(alias.member_id):null;
 if(linked)return canonical(linked.display_name);
 const current=members().find(m=>canonical(m.display_name)===k);
 if(current)return canonical(current.display_name);
 return knownLegacyNames[k]||k;
}
function displayTrainNumber(a){
 const n=Number(a.train_no||String(a.slot||'').match(/^Train ([12])\b/i)?.[1]);
 return n===2?2:1;
}
function displayTrainSlot(a){
 const n=displayTrainNumber(a);return 'Train '+n+' · '+(n===1?'00:00':'12:00')+' ST';
}
function trainRecords(){
 const liveDates=new Set((state.data?.awards||[]).map(a=>a.train_date));
 const legacy=(state.data?.trainLegacy||[]).filter(a=>!liveDates.has(a.train_date)).map(a=>({
  id:'legacy:'+a.train_date,train_date:a.train_date,member_id:legacyKey(a.driver_name),vip_member_id:legacyKey(a.vip_name),
  source:a.source,slot:a.selection_label,legacy:true,driverName:a.driver_name,vipName:a.vip_name,notes:a.notes,originalDriverName:a.original_driver_name,replacementReason:a.replacement_reason,updatedBy:a.updated_by
 }));
 const live=(state.data?.awards||[]).map(a=>({
  ...a,member_id:legacyKey(memberName(a.member_id)),vip_member_id:a.vip_member_id?legacyKey(memberName(a.vip_member_id)):'',
  driverName:memberName(a.member_id),vipName:a.vip_member_id?memberName(a.vip_member_id):'Not recorded',legacy:false
 }));
 return [...legacy,...live].sort((a,b)=>a.train_date.localeCompare(b.train_date)||displayTrainNumber(a)-displayTrainNumber(b));
}
function labelForTrainKey(key){
 const record=trainRecords().find(a=>a.member_id===key||a.vip_member_id===key);
 return record?(record.member_id===key?record.driverName:record.vipName):key;
}
function currentTrainWarnings(){
 if(!state.data)return [];
 const driver=$('train-member').value,vip=$('train-vip').value;
 if(!driver&&!vip)return [];
 const driverName=driver?memberName(driver):'',vipName=vip?memberName(vip):'';
 const label=key=>driver&&key===legacyKey(driverName)?driverName:vip&&key===legacyKey(vipName)?vipName:labelForTrainKey(key);
 return trainWarnings(trainRecords(),{train_date:$('train-date').value,member_id:driver?legacyKey(driverName):'',vip_member_id:vip?legacyKey(vipName):'',source:$('train-source').value,slot:$('train-slot').value},label);
}
function eligibilityWarnings(){
 const root=$('train-eligibility-warnings');root.replaceChildren();
 if(!state.data)return;
 const issues=currentTrainWarnings();
 const isDonation=$('train-source').value==='donations'||/\btop\s+(?:donat(?:ion|ions)?|donor)\b/i.test($('train-slot').value);
 if(isDonation){
  const saved=state.advice;
  if(!saved||saved.date!==$('train-date').value||saved.mode!==$('train-source').value||!Array.isArray(saved.r4MemberIds))
   root.append(text('p','Verifying current R4 train roster…','stat-muted'));
  else{
   const r4s=new Set(saved.r4MemberIds);
   for(const id of [$('train-member').value,$('train-vip').value])if(id&&r4s.has(id))issues.push(memberName(id)+' is R4 and cannot take a Top Donation train (conductor or VIP).');
  }
 }
 if(issues.length){root.append(text('strong','⚠ '+issues.length+' train rule warning'+(issues.length===1?'':'s'),'train-warning-title'));issues.forEach(s=>root.append(text('p',s,'train-rule-warning')))}
 root.append(text('p','Conductor: once per five-week Stage, except R4 conductor trains on Thursday and Saturday. VIP: once per Monday-to-Sunday week across all trains. Optional VIP Stage mode prioritizes people who have not been VIP this Stage.','stat-muted'));
 root.append(text('p','R4 must also verify hive position, member rank, Wednesday first-timer preference and approved exceptions.','stat-muted'));
}

function openLegacyTrainEditor(award,card){
 const root=$('train-editor');if(!root.hidden&&root.dataset.date===award.train_date){root.hidden=true;root.replaceChildren();return}
 root.replaceChildren();root.dataset.date=award.train_date;root.hidden=false;
 const form=text('div',null,'train-edit train-legacy-editor');
 const title=text('strong','Edit '+award.train_date+' train','train-edit-heading');
 const known=document.createElement('datalist');known.id='train-names-'+award.train_date;
 // Autocomplete only active names; the saved historical value remains editable.
 const names=[...new Set(members().map(m=>m.display_name))].filter(Boolean);
 names.sort((a,b)=>a.localeCompare(b)).forEach(n=>known.append(new Option(n)));
 const field=(labelText,value)=>{const label=text('label',labelText),input=document.createElement('input');input.type='text';input.maxLength=100;input.value=value;input.setAttribute('list',known.id);label.append(input);form.append(label);return input};
 form.append(title,known);
 const driver=field('Actual conductor',award.driverName),vip=field('VIP passenger',award.vipName);
 const whyLabel=text('label','Reason for change'),why=document.createElement('select');
 for(const v of ['No-show','Leader adjustment','Correction','Other'])why.append(new Option(v,v));
 whyLabel.append(why);form.append(whyLabel);
 const detailLabel=text('label','Additional details (optional)'),detail=document.createElement('input');
 detail.type='text';detail.maxLength=250;detail.placeholder='e.g. Bob was unavailable and Spuddy took over';
 detailLabel.append(detail);form.append(detailLabel);
 if(award.originalDriverName)form.append(text('p','Original conductor: '+award.originalDriverName,'stat-muted'));
 const buttons=text('div',null,'train-editor-actions'),save=text('button','Save changed conductor / VIP','stat-button primary'),cancel=text('button','Cancel','stat-button');
 save.type='button';cancel.type='button';
 cancel.addEventListener('click',()=>{root.replaceChildren();root.hidden=true});
 save.addEventListener('click',()=>{
  const newDriver=driver.value.trim(),newVip=vip.value.trim();
  if(!newDriver||!newVip||normalize(newDriver)===normalize(newVip)){notice('Choose two different names for conductor and VIP.',true);return}
  if(newDriver===award.driverName&&newVip===award.vipName){notice('Change the conductor or VIP before saving.',true);return}
  const reason=why.value+(detail.value.trim()?': '+detail.value.trim():'');
  const proposed={...award,member_id:legacyKey(newDriver),vip_member_id:legacyKey(newVip)};
  const issues=trainWarnings(trainRecords().filter(a=>a.id!==award.id),proposed,labelForTrainKey);
  if(issues.length&&!confirm('Review potential rule conflicts:\\n\\n'+issues.join('\\n')+'\\n\\nSave this change anyway?'))return;
  action(()=>post({action:'update_legacy_train',train_date:award.train_date,expected_driver_name:award.driverName,expected_vip_name:award.vipName,driver_name:newDriver,vip_name:newVip,reason}), 'Train updated. Original driver and replacement reason retained in history.');
 });
 buttons.append(save,cancel);form.append(buttons);root.append(form);root.scrollIntoView({block:'center'});
}

function trainCalendar(){
 const editPanel=$('train-editor');editPanel.replaceChildren();editPanel.hidden=true;
 const root=$('train-calendar');root.replaceChildren();
 const range=stageRange(state.trainStage);$('train-stage-dates').textContent='Stage '+state.trainStage+' · '+range.start+' to '+range.end+' · 5 weeks / 35 days';
 const entries=trainRecords(),schedule=new Map();
 for(const item of entries){if(!schedule.has(item.train_date))schedule.set(item.train_date,[]);schedule.get(item.train_date).push(item)}
 const table=text('table',null,'train-grid'),thead=text('thead'),header=text('tr'),tbody=text('tbody');
 weekdays.forEach(day=>header.append(text('th',day)));thead.append(header);
 const stageIssues=[];
 for(let w=0;w<5;w++){
  const row=text('tr');
  for(let d=0;d<7;d++){
   const date=trainAddDays(range.start,w*7+d),td=text('td',null,'train-cell'),current=schedule.get(date)||[];
   const dateBtn=text('button',date.slice(5),'train-date-button');dateBtn.type='button';dateBtn.title='Select '+date+' for train planning';
   dateBtn.addEventListener('click',()=>{if(date>='2026-12-07'){document.dispatchEvent(new CustomEvent('utw-double-train-plan',{detail:{date}}));return;}document.dispatchEvent(new CustomEvent('r4:focus',{detail:{focus:'train-legacy'}}));$('historical-train-scheduler').open=true;$('train-date').value=date;const slot=current[0]?.slot||trainLabelForDate(state.trainStage,date)||trainLabel[d];$('train-slot').value=slot;$('train-source').value=inferTrainMode(slot,current[0]?.source);opt('train-member',true);opt('train-vip',true);candidates();eligibilityWarnings();$('train-date').scrollIntoView({block:'center'})});
   const sundayVS=date>='2026-12-07'&&d===6;td.append(dateBtn,text('small',sundayVS?'VS Rankings':date>='2026-12-07'?(trainLabelForDate(state.trainStage,date)||trainLabel[d]):(current[0]?.slot||trainLabelForDate(state.trainStage,date)||trainLabel[d]),'train-type'));
   for(const award of (date>='2026-12-07'?[1,2].map(n=>current.find(a=>displayTrainNumber(a)===n)||{pendingTrainNo:n}):current)){
    if(award.pendingTrainNo){td.append(text('small',displayTrainSlot({train_no:award.pendingTrainNo})+' · Pending Assignment','train-unassigned'));continue;}
    const item=text('div',null,'train-entry'+(award.legacy?' train-archive-entry':'')+(isR4Train(award)?' train-r4-entry':''));
    if(award.train_date>='2026-12-07')item.append(text('small',displayTrainSlot(award)+(sundayVS?' · VS Rankings':''),'train-type'));item.append(text('strong','D: '+(award.legacy?displayTrainName(award.driverName):award.driverName)),text('span','VIP: '+(award.legacy?displayTrainName(award.vipName):award.vipName)));
    if(award.legacy)item.append(text('small','Spreadsheet history','train-archive-note'));
    if(isR4Train(award))item.append(text('small','R4 train · separate eligibility','train-archive-note'));
    if(award.notes)item.append(text('small',award.notes,'train-archive-note'));
    if(award.originalDriverName&&award.originalDriverName!==award.driverName)item.append(text('small','Originally: '+award.originalDriverName,'train-archive-note'));
    if(award.replacementReason)item.append(text('small','Change: '+award.replacementReason,'train-archive-note'));
    if(award.legacy){const edit=text('button','Edit conductor / VIP','stat-button train-edit-button');edit.type='button';edit.addEventListener('click',()=>openLegacyTrainEditor(award,item));item.append(edit)}
    const previous=entries.filter(a=>award.train_date>='2026-12-07'?a.id!==award.id:a.train_date<award.train_date);
    const issues=trainWarnings(previous,award,labelForTrainKey);
    if(issues.length){item.classList.add('train-entry-warning');item.append(text('small','⚠ Review repeat recipient','train-issue'));stageIssues.push(...issues)}
    td.append(item);
   }
   if(date<'2026-12-07'&&!current.length)td.append(text('small','Unassigned','train-unassigned'));
   row.append(td);
  }
  tbody.append(row);
 }
 table.append(thead,tbody);root.append(table);
 const warnings=$('train-stage-warnings');warnings.replaceChildren();
 if(stageIssues.length){warnings.append(text('strong','⚠ '+stageIssues.length+' possible eligibility warning'+(stageIssues.length===1?'':'s')+' in this Stage','train-warning-title'));
  const details=document.createElement('details');const summary=text('summary','Review flagged historical assignments');details.append(summary);stageIssues.forEach(issue=>details.append(text('p',issue,'train-rule-warning')));warnings.append(details);
 }else warnings.append(text('p','No repeat-recipient warnings found in this Stage. Other eligibility checks still require R4 review.','stat-muted'));
}

function trainHistory(){
 const root=$('train-history');root.replaceChildren();if(!state.data.awards.length){root.append(elEmpty('The spreadsheet archive is displayed above. No editable train assignments have been added for this Stage.'));return}
 for(const award of [...state.data.awards].sort((a,b)=>b.train_date.localeCompare(a.train_date)||displayTrainNumber(a)-displayTrainNumber(b))){const row=text('div',null,'stat-row');row.append(text('strong',award.train_date+' · '+(award.train_date>='2026-12-07'?displayTrainSlot(award):award.slot)+' · Conductor: '+memberName(award.member_id)+' · VIP: '+(award.vip_member_id?memberName(award.vip_member_id):'Not recorded')));row.append(text('p',award.source.toUpperCase()+(award.reason?' · '+award.reason:''),'stat-muted'));
  const edit=text('button','Edit conductor / VIP','stat-button');edit.type='button';edit.addEventListener('click',()=>{
   if(award.train_date>='2026-12-07'){const trainNo=Number(String(award.slot||'').match(/^Train ([12])\b/i)?.[1]);document.dispatchEvent(new CustomEvent('utw-double-train-plan',{detail:{date:award.train_date,trainNo}}));return;}const existing=row.querySelector('.train-edit');if(existing){existing.remove();return}
   const fields=text('div',null,'train-edit stat-fields');
   const makePicker=(labelText,selected)=>{const label=text('label',labelText),select=document.createElement('select');select.append(new Option('Choose active member…',''));for(const m of members())select.append(new Option(m.display_name,m.id));if(selected)select.value=selected;label.append(select);fields.append(label);return select};
   const conductor=makePicker('Conductor',award.member_id);
   const vip=makePicker('VIP',award.vip_member_id);
   const why=text('label','Reason for replacement'),reason=document.createElement('input');reason.type='text';reason.maxLength=200;reason.placeholder='e.g. Bob did not show up';why.append(reason);fields.append(why);
   const save=text('button','Save conductor + VIP','stat-button primary');save.type='button';
   save.addEventListener('click',()=>{if(!conductor.value||!vip.value||conductor.value===vip.value){notice('Choose two different members for conductor and VIP.',true);return}if(conductor.value!==award.member_id&&!reason.value.trim()){notice('Please give a reason for changing the conductor.',true);return}const proposed={id:award.id,train_date:award.train_date,member_id:legacyKey(memberName(conductor.value)),vip_member_id:legacyKey(memberName(vip.value)),source:award.source,slot:award.slot};const issues=trainWarnings(trainRecords().filter(a=>a.id!==award.id),proposed,labelForTrainKey);if(issues.length&&!confirm('Review train warnings before editing:\n\n'+issues.join('\n')+'\n\nSave the change anyway?'))return;action(()=>post({action:'update_award',id:award.id,member_id:conductor.value,vip_member_id:vip.value,reason:reason.value.trim()}),'Train conductor and VIP updated, with change reason saved.')});
   fields.append(save);row.append(fields);
  });row.append(edit);
  if(award.train_date<'2026-12-07'){const button=text('button','Remove mistaken assignment','stat-button');button.addEventListener('click',()=>{if(confirm('Delete this train assignment?'))action(()=>post({action:'delete_award',id:award.id}),'Assignment removed.')});row.append(button);}root.append(row)
 }
}
function render(){if(!state.data)return;overview();archive();imports();memberFields();void dsTeamBoards();void loadDsArchive();exceptionList();trainHistory();trainCalendar();candidates();eligibilityWarnings();trainHistoryChecker?.refresh()}
async function load(){
 const week=$('week').value;state.season=$('season').value;
 if(!validDate(week)||monday(week)!==week){notice('Select a Monday for the week.',true);return}
 state.week=week;$('sync').textContent='Loading…';
 try{const [r,archiveResponse]=await Promise.all([fetch('/api/r4-stats?week='+encodeURIComponent(week)+'&season='+encodeURIComponent(state.season)+'&train_stage='+encodeURIComponent(state.trainStage),{credentials:'same-origin',cache:'no-store'}),fetch('/api/r4-stats?archive=1&season='+encodeURIComponent(state.season),{credentials:'same-origin',cache:'no-store'})]);if(r.status===401||archiveResponse.status===401){location.href='/r4-planner';return}const [data,history]=await Promise.all([r.json(),archiveResponse.json()]);if(!r.ok)throw Error(data.error||'Data unavailable');if(!archiveResponse.ok)throw Error(history.error||'Archive unavailable');state.data=data;state.archiveImports=history.imports||[];const season=$('season');const prev=season.value;season.replaceChildren(...(data.seasons||[]).map(x=>new Option(x.label,x.id)));if([...season.options].some(x=>x.value===prev))season.value=prev;render();$('sync').textContent='Synced · '+new Date().toLocaleTimeString()}catch(e){$('sync').textContent='Unavailable';notice(e.message,true)}
}
function csvIssue(item){
 if(item.status==='invalid')return item.error;
 if(!validTarget(item.metric,item.period))return 'Select a valid date. Weekly VS and donations must use a Monday.';
 const clash=state.csvQueue.some(other=>other!==item&&other.status!=='invalid'&&other.metric===item.metric&&other.period===item.period);
 if(clash)return 'Another selected file uses the same stat type and date. Adjust one or remove the duplicate to avoid overwriting it.';
 try{rowsFromCsv(item.matrix,item.nameCol,item.pointsCol)}catch(e){return e.message}
 return '';
}
function csvField(caption,control){
 const label=text('label');label.append(text('span',caption),control);return label;
}
function csvSelect(values,selected,callback){
 const select=document.createElement('select');
 for(const [value,label] of values)select.append(new Option(label,String(value)));
 select.value=String(selected);select.addEventListener('change',()=>callback(select.value));
 return select;
}
function renderCsvQueue(){
 const root=$('csv-batch');root.replaceChildren();
 const total=state.csvQueue.length,uploaded=state.csvQueue.filter(e=>e.status==='uploaded').length;
 const failed=state.csvQueue.filter(e=>e.status==='failed').length;
 const pending=state.csvQueue.filter(e=>e.status!=='uploaded'&&e.status!=='invalid');
 const needsAttention=pending.filter(e=>csvIssue(e)).length+state.csvQueue.filter(e=>e.status==='invalid').length;
 for(const item of state.csvQueue){
  const card=text('article',null,'stat-batch-card');
  const heading=text('div',null,'stat-batch-heading'),title=text('div');
  title.append(text('strong',item.file.name),text('small',Math.ceil(item.file.size/1024)+' KB · '+(item.matrix?.length||0)+' members','stat-muted'));
  const remove=text('button','Remove','stat-button');remove.type='button';remove.disabled=csvBusy;
  remove.addEventListener('click',()=>{state.csvQueue=state.csvQueue.filter(e=>e!==item);renderCsvQueue()});
  heading.append(title,remove);card.append(heading);
  const issue=item.status==='uploaded'?'':csvIssue(item);
  const status=item.status==='uploaded'?'✓ Uploaded ('+item.result.rows+' members)':
   item.status==='uploading'?'Uploading…':item.status==='invalid'?'File needs attention: '+item.error:
   issue?'Fix before upload: '+issue:item.status==='failed'?'Upload failed: '+item.error:'Ready to upload';
  card.append(text('p',status,'stat-batch-state'+(issue||item.status==='failed'?' error':item.status==='uploaded'?' complete':'')));
  if(item.status!=='invalid'){
   const lock=csvBusy||item.status==='uploaded';
   const fields=text('div',null,'stat-fields');
   const metric=csvSelect([['vs_daily','VS Daily Results'],['vs_weekly','VS Weekly Total'],['donations_weekly','Donations Record']],item.metric,value=>{item.metric=value;item.period=targetFromCsvDate(value,item.detectedDate);if(item.status==='failed')item.status='ready';renderCsvQueue()});
   metric.disabled=lock;
   const day=text('div',item.detectedDate+(item.metric==='vs_daily'?'':' → Week of '+item.period),'stat-detected-date');
   const names=csvSelect(item.head.map((h,i)=>[i,h]),item.nameCol,value=>{item.nameCol=Number(value);if(item.status==='failed')item.status='ready';renderCsvQueue()});
   const points=csvSelect(item.head.map((h,i)=>[i,h]),item.pointsCol,value=>{item.pointsCol=Number(value);if(item.status==='failed')item.status='ready';renderCsvQueue()});
   names.disabled=lock;points.disabled=lock;
   fields.append(csvField('Stat type',metric),csvField('CSV report date',day),csvField('Name column',names),csvField('Points / total column',points));
   card.append(fields);
   const preview=text('details',null,'stat-batch-preview'),summary=text('summary','Preview first 5 rows');preview.append(summary);
   const wrap=text('div',null,'stat-scroll'),table=text('table',null,'stat-table');
   const thead=text('tr');['Name','Points / donations'].forEach(h=>thead.append(text('th',h)));table.append(thead);
   for(const row of item.matrix.slice(0,5)){const tr=text('tr');[row[item.nameCol],row[item.pointsCol]].forEach(x=>tr.append(text('td',x||'')));table.append(tr)}
   wrap.append(table);preview.append(wrap);card.append(preview);
  }
  root.append(card);
 }
 $('import').disabled=csvBusy||!pending.length;
 $('import').textContent=csvBusy?'Uploading / reading files…':pending.length?'Upload '+pending.length+' queued CSV'+(pending.length===1?'':'s'):'Choose CSV files to upload';
 $('clear-batch').disabled=csvBusy||!total;
 $('csv-file').disabled=csvBusy;
 $('season').disabled=csvBusy;
 $('metric').disabled=csvBusy;
 
 $('csv-batch-status').textContent=!total?'Select multiple CSV files above to start.':
  total+' selected · '+uploaded+' uploaded'+(needsAttention?' · '+needsAttention+' need fixes':'')+(failed?' · '+failed+' upload errors':'')+(csvBusy?' · Working through files one at a time':'');
}
async function csvChanged(){
 const input=$('csv-file'),files=[...input.files];input.value='';
 if(!files.length)return;
 if(csvBusy)return;
 const existing=new Set(state.csvQueue.map(e=>e.key));
 const next=[],skipped=[];
 for(const file of files){
  const key=file.name+'|'+file.size+'|'+file.lastModified;
  if(existing.has(key)){skipped.push(file.name+' (already selected)');continue}
  if(state.csvQueue.length+next.length>=20){skipped.push(file.name+' (20-file limit)');continue}
  existing.add(key);next.push({file,key,id:++nextCsvId,status:'reading'});
 }
 csvBusy=true;renderCsvQueue();
 for(const item of next){
  const metric=$('metric').value;
  Object.assign(item,{metric,detectedDate:'',period:'',head:[],matrix:[],nameCol:0,pointsCol:1,error:'',result:null});
  try{
   if(!/\.csv$/i.test(item.file.name))throw Error('Choose a CSV (.csv) file.');
   if(item.file.size>1024*1024)throw Error('CSV must be under 1 MB.');
   if(!item.file.size)throw Error('CSV is empty.');
   const parsed=csvForReport(await item.file.text());
   if(!parsed.date)throw Error(parsed.error||'Unable to find reporting date in CSV.');
   item.head=parsed.head;item.matrix=parsed.matrix;item.detectedDate=parsed.date;item.period=targetFromCsvDate(metric,item.detectedDate);
   item.nameCol=guessColumn(item.head,/name|commander|player|nickname|member|ign/,0);
   item.pointsCol=guessColumn(item.head,/points|score|donat|contribut|total/,Math.min(1,item.head.length-1));
   item.status='ready';
  }catch(e){item.status='invalid';item.error=e.message}
  state.csvQueue.push(item);
 }
 csvBusy=false;renderCsvQueue();
 if(skipped.length)notice(skipped.length+' file(s) skipped: '+skipped.slice(0,3).join('; ')+(skipped.length>3?'…':''),true);
 else notice(next.length+' file(s) added. Review each date, stat type and column mapping before uploading.');
}
async function uploadCsvQueue(){
 if(csvBusy)return;
 const pending=state.csvQueue.filter(item=>item.status!=='uploaded'&&item.status!=='invalid');
 const valid=pending.filter(item=>!csvIssue(item));
 if(!valid.length){notice('No valid queued files. Correct the highlighted errors or choose another CSV.',true);return}
 const season=state.season;
 csvBusy=true;renderCsvQueue();
 let saved=0,failed=0,stopped=false,latestVsWeek='';
 try{
  for(const item of valid){
   item.status='uploading';item.error='';renderCsvQueue();
   try{
    const rows=rowsFromCsv(item.matrix,item.nameCol,item.pointsCol);
    const result=await post({action:'import',season_id:season,metric:item.metric,period:item.period,filename:item.file.name,rows});
    item.status='uploaded';item.result=result;saved++;if(item.metric==='vs_daily'||item.metric==='vs_weekly'){const w=weekOf(item.period);if(w>latestVsWeek)latestVsWeek=w}
   }catch(e){
    item.status='failed';item.error=e.message;failed++;
    if(e.message.includes('sign-in expired')){stopped=true;break}
   }
   renderCsvQueue();
  }
 }finally{csvBusy=false;renderCsvQueue()}
 if(saved){if(latestVsWeek)$('week').value=latestVsWeek;await load();if(latestVsWeek)showTab('vsarchive')}
 const left=state.csvQueue.filter(item=>item.status!=='uploaded'&&item.status!=='invalid'&&csvIssue(item)).length+state.csvQueue.filter(item=>item.status==='invalid').length;
 notice(saved+' CSV'+(saved===1?'':'s')+' imported to '+season+'.'+(failed?' '+failed+' failed, with reasons shown beside the files.':'')+(left?' '+left+' need corrections.':'')+(stopped?' Sign in again before retrying.':''),!!failed||!!left);
}
function wire(){
 conductorSearch=initConductorSearch({select:$('train-member'),input:$('train-member-search'),list:$('train-member-suggestions'),getAliases:selectionAliases});
 trainHistoryChecker=initTrainHistoryChecker({getMembers:members,getAliases:selectionAliases});
 const today=serverToday(),week=monday(today);
 state.trainStage=stageForDate(today);for(let stage=7;stage<=30;stage++){const range=stageRange(stage);$('train-stage').append(new Option('Stage '+stage+' · '+range.start+' to '+range.end,stage))}$('train-stage').value=String(state.trainStage);
 $('week').value=week;$('ds-date').value=latestDsFriday(today);$('ds-date').max=latestDsFriday(today);$('train-date').value=today>='2026-12-07'?'2026-12-06':today;$('exception-start').value=today;$('exception-end').value=today;
 $('reload').addEventListener('click',()=>{load();document.dispatchEvent(new CustomEvent('utw-double-train-refresh'));});
 document.addEventListener('utw-double-train-saved',event=>{const d=event.detail?.date;if(validDate(d)){state.trainStage=stageForDate(d);$('train-stage').value=String(state.trainStage);}void load();});
 $('season').value='post-s5';$('season').addEventListener('change',load);
 $('season-report').addEventListener('click',async()=>{try{const response=await fetch('/api/r4-stats?report=1&season='+encodeURIComponent(state.season),{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'Could not generate report');const columns=['member_name','vs_daily_total','vs_weekly_total','donations_total','recorded_vs_days','recorded_vs_weeks','trains_awarded'];const csv=[columns.join(','),...(data.rows||[]).map(row=>columns.map(k=>'\"'+String(row[k]??'').replaceAll('"','""')+'\"').join(','))].join('\r\n');const object=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=object;a.download='utw-season-report-'+state.season+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(object),1500);notice('Season report downloaded.')}catch(e){notice(e.message,true)}});
 $('week').addEventListener('change',()=>{if($('week').value<'2026-12-07')$('train-date').value=$('week').value;const friday=dateAdd($('week').value,4);$('ds-date').value=friday<=today?friday:latestDsFriday(today);load()});
 $('ds-date').addEventListener('change',()=>void dsTeamBoards());
 for(const team of ['a','b']){
  dsCsvEl(team,'date').value=latestDsFriday(today);dsCsvEl(team,'date').max=latestDsFriday(today);
  dsCsvEl(team,'preview').addEventListener('click',()=>void previewDsCsv(team));
  for(const field of ['date','mode','outcome','opponent','file'])dsCsvEl(team,field).addEventListener('change',()=>resetDsCsv(team));
  $('season').addEventListener('change',()=>resetDsCsv(team));
 }
 $('ds-csv-template').addEventListener('click',downloadDsCsvTemplate);
 document.addEventListener('utw:open-ds-csv',e=>openDsTeamCsv(e.detail?.team,e.detail?.date));
 $('ds-archive-refresh').addEventListener('click',()=>void loadDsArchive());
 for(const id of ['ds-archive-from','ds-archive-to','ds-archive-team','ds-archive-player'])$(id).addEventListener('input',renderDsArchive);
 $('ds-archive-reset').addEventListener('click',()=>{for(const id of ['ds-archive-from','ds-archive-to','ds-archive-team','ds-archive-player'])$(id).value='';renderDsArchive()});
 $('ds-scan-a').addEventListener('click',()=>openDsTeamScanner('a'));
 $('ds-scan-b').addEventListener('click',()=>openDsTeamScanner('b'));
 $('ds-manual-save').addEventListener('click',()=>void saveManualDsTeam());
 document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>showTab(button.dataset.tab)));
 $('vs-refresh').addEventListener('click',load);
 $('daily-date').addEventListener('change',()=>lines('daily-vs',ranking('vs_daily',$('daily-date').value),20,'vs_daily'));
 $('csv-file').addEventListener('change',csvChanged);
 renderCsvQueue();
 $('import').addEventListener('click',uploadCsvQueue);
 $('clear-batch').addEventListener('click',()=>{if(!csvBusy){state.csvQueue=[];renderCsvQueue();notice('')}});
 $('member-search').addEventListener('input',directory);$('member-status-filter')?.addEventListener('change',directory);
 $('merge').addEventListener('click',()=>{const from=$('merge-from').value,to=$('merge-to').value;
  if(!from||!to||from===to){notice('Choose different records.',true);return}
  if(confirm('Permanently merge '+memberName(from)+' into '+memberName(to)+'? This also merges DS results and train history.'))action(()=>post({action:'merge',source:from,target:to}),'Member records merged. Historic points now follow the correct person.');
 });
 $('alias-save').addEventListener('click',()=>action(()=>post({action:'alias',member_id:$('alias-member').value,alias:$('alias-name').value}),'Nickname added to the member.'));
 $('train-stage').addEventListener('change',()=>{state.trainStage=Number($('train-stage').value);load()});
 $('train-source').addEventListener('change',()=>{
  const date=$('train-date').value,mode=$('train-source').value,slot=$('train-slot');
  if(mode==='never'&&!/no train|vote|roulette/i.test(slot.value))slot.value='Never had a train / participation';
  if(mode==='vs'&&validDate(date)&&new Date(date+'T00:00:00Z').getUTCDay()===6&&/^R4(?:\s|$)/i.test(slot.value))slot.value='Saturday VS top scores';
  if(mode==='r4'&&slot.value==='Saturday VS top scores')slot.value=trainLabelForDate(stageForDate(date),date)||'R4 train';
  if(mode==='vs'||mode==='donations'){setConductorSelection('');$('train-vip').value=''}
  if(mode==='ds')updateDsTrainSlot();
  candidates();eligibilityWarnings();
 });
 $('train-date').addEventListener('change',()=>{const date=$('train-date').value;if(!validDate(date))return;const stage=stageForDate(date);const label=trainLabelForDate(stage,date);if(label){$('train-slot').value=label;$('train-source').value=inferTrainMode(label)}if(stage!==state.trainStage){state.trainStage=stage;$('train-stage').value=String(stage);load()}else{opt('train-member',true);opt('train-vip',true);candidates();eligibilityWarnings()}});
 $('train-ds-team').addEventListener('change',()=>{updateDsTrainSlot();setConductorSelection('');void candidates()});
 $('train-member').addEventListener('change',()=>{showVipAdvice(state.advice,{autoSelect:!!state.advice?.scoreRanked});eligibilityWarnings()});$('train-vip').addEventListener('change',eligibilityWarnings);$('train-vip-mode').addEventListener('change',()=>{candidates();eligibilityWarnings()});$('train-slot').addEventListener('change',()=>{candidates();eligibilityWarnings()});
 $('award').addEventListener('click',()=>{if($('train-date').value>='2026-12-07'){document.dispatchEvent(new CustomEvent('utw-double-train-plan',{detail:{date:$('train-date').value}}));return;}const mode=$('train-source').value,source=mode==='never'&&/^r4/i.test($('train-slot').value)?'r4':mode==='never'?'manual':mode,date=$('train-date').value,id=$('train-member').value,vipId=$('train-vip').value,reason=$('train-reason').value.trim();
  if(!id||!vipId||!date||id===vipId){notice('Select a date and two different members: conductor and VIP.',true);return}
   if(departedOn(id,date)||departedOn(vipId,date)){notice('A selected player is no longer in UTW. Choose an active member for this date.',true);return}
  const advice=state.advice?.date===date&&state.advice?.mode===mode&&state.advice?.vipMode===$('train-vip-mode').value?state.advice:null;
   const donationTrain=source==='donations'||/\btop\s+(?:donat(?:ion|ions)?|donor)\b/i.test($('train-slot').value);
   if(donationTrain){
    if(!Array.isArray(advice?.r4MemberIds)){notice('Load the UTW R4 Roles list before selecting a Top Donation train.',true);return}
    const r4s=new Set(advice.r4MemberIds);
    if(r4s.has(id)||r4s.has(vipId)){notice('R4 members cannot be conductor or VIP for Top Donation trains. Choose two eligible members.',true);return}
   }
   const selected=advice?.candidates?.find(c=>c.id===id);
   if(selected&&!selected.eligible&&(!reason||!confirm('Saved train records flag this conductor:\\n'+selected.reasons.join('\\n')+'\\nSave override anyway?'))){notice('Add an override reason and confirm the eligibility warning.',true);return}
    const vipChoice=advice?.vipCandidates?.find(v=>v.id===vipId);
    if(vipChoice&&!vipChoice.eligible&&(!reason||!confirm('Saved train records flag this VIP:\\n'+vipChoice.reasons.join('\\n')+'\\nSave VIP override anyway?'))){notice('Add a VIP override reason and confirm the eligibility warning.',true);return}
   const blocked=[...activeException(id,source,date),...activeException(vipId,source,date)];
  if(blocked.length&&(!reason||!confirm('A selected player has an active exception. Save a manual override with the stated reason?'))){notice('An override reason and confirmation are required for an excepted member.',true);return}
  const warnings=currentTrainWarnings();if(warnings.length&&!confirm('Review train eligibility warnings:\n\n'+warnings.join('\n')+'\n\nRecord this assignment anyway?'))return;
  const selectedSlot=source==='ds'?
   ('DS Team '+$('train-ds-team').value.toUpperCase()+
    (/^DS Team [AB]$/i.test($('train-slot').value.trim())?'':' · '+$('train-slot').value.replace(/^DS Team [AB]\s*·?\s*/i,'').slice(0,36))).slice(0,50):
   $('train-slot').value;
  action(()=>post({action:'award',season_id:state.season,train_date:date,slot:selectedSlot,member_id:id,vip_member_id:vipId,source,reason}), 'Conductor and VIP recorded.');
 });
 $('exception-save').addEventListener('click',()=>action(()=>post({action:'exception',member_id:$('exception-member').value,scope:$('exception-scope').value,starts_on:$('exception-start').value,ends_on:$('exception-end').value,reason:$('exception-reason').value}), 'Exception saved.'));
 initScreenshotWizard({getMembers:members,getAliases:selectionAliases,getSeason:()=>state.season,reload:load,submit:post,today:serverToday});
 const initialTab=new URLSearchParams(location.search).get('tab');
 if(['overview','duel','members','thp','ds','trains','vsarchive','scanner','uploads'].includes(initialTab))showTab(initialTab);
 else if(new URLSearchParams(location.search).get('duel')==='1')showTab('duel');
 else if(new URLSearchParams(location.search).get('trains')==='1')showTab('trains');
 else if(new URLSearchParams(location.search).get('thp')==='1')showTab('thp');
 load();
}
wire();
})();

