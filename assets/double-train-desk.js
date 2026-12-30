import {saveContestStandings,rouletteSaveTies,validateSaveTieOrder,saveTieGroups} from '../lib/vs-save-contest.mjs';

const t=(()=>{
// Draft UTW double-train rule engine. Offline only; no network or persistence.
const EFFECTIVE_DATE='2026-12-07';
const R4_ROSTER=Object.freeze([
 {label:'Baba',memberId:'sample-r4-177'},
 {label:'Catalyst',memberId:'sample-r4-246'},
 {label:'Savvy',memberId:'sample-r4-312'},
 {label:'Tiny',memberId:'sample-r4-377'},
 {label:'Movich',memberId:'sample-r4-444'},
 {label:'Noosh',memberId:'sample-r4-510'},
 {label:'Devi',memberId:'sample-r4-575'},
 {label:'Crum',memberId:'sample-r4-640'},
 {label:'Chibi Tsarina Aura',memberId:'sample-r4-719'},
 {label:'SeaBeast',memberId:'sample-r4-788'},
 {label:'BambiTheFirst',memberId:'sample-r4-862'}
]);
const SCHEDULE=Object.freeze(['vs','ds','donations','never','r4','roulette','r4']);
const LABELS=Object.freeze({ds:'Desert Storm MVP',donations:'Top Donations',never:'Never Had a Train / R4 Vote',r4:'R4/5 Rotation',roulette:'Roulette',vs:'VS Rankings',save:'VS Save Contest',manual:'R4-approved alternative'});
const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const day=date=>new Date(date+'T00:00:00Z').getUTCDay();
// Train assignments run Sunday through Saturday; VS score records still start Monday.
const weekStart=date=>shift(date,-day(date));
// Use the existing 35-day calendar anchored at Stage 13, August 3, 2026.
const calendarStart=date=>shift('2026-08-03',Math.floor((Date.parse(date+'T00:00:00Z')-Date.parse('2026-08-03T00:00:00Z'))/(35*86400000))*35);
const calendarEnd=date=>shift(calendarStart(date),34);
const serverToday=(now=new Date())=>new Date(now.getTime()-2*3600000).toISOString().slice(0,10);
const isValidDate=date=>typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
function scheduleFor(date){if(!isValidDate(date))throw Error('Invalid server date');return date<EFFECTIVE_DATE?null:SCHEDULE[day(date)];}
function sourceWeek(date,mode){return ['vs','save','donations','ds','roulette'].includes(mode)?shift(weekStart(date),-6):null;}
const r4IdSet=new Set(R4_ROSTER.map(r=>r.memberId));
const dateOf=r=>r.train_date??r.date;
const conductorOf=r=>r.member_id??r.conductorId??null;
const vipOf=r=>r.vip_member_id??r.vipId??null;
const slotOf=r=>r.train_no??r.trainNo??null;
const idKey=x=>x?.id;
const normalized=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('und');
function makeNameResolver(members,aliases=[]){
 const map=new Map();
 for(const [name,id] of [...members.map(m=>[m.display_name??m.name,m.id]),...aliases.map(a=>[a.alias,a.member_id]),...aliases.map(a=>[a.alias_key,a.member_id])]){
  const key=normalized(name); if(!key||!id)continue; if(!map.has(key))map.set(key,new Set());map.get(key).add(id);
 }
 return name=>{const found=map.get(normalized(name));return found?.size===1?[...found][0]:null;};
}
// Historical same-date precedence applies ONLY to pre-cutover dates. Future legacy
// planning rows must be reconciled explicitly, not treated as completed reservations.
function mergeHistory({awards=[],legacy=[],resolve=()=>null}){
 const days=new Set(awards.filter(a=>dateOf(a)<EFFECTIVE_DATE).map(dateOf));
 const history=awards.map(a=>({...a,train_date:dateOf(a),member_id:conductorOf(a),vip_member_id:vipOf(a),train_no:slotOf(a)}));
 for(const a of legacy){if(a.train_date>=EFFECTIVE_DATE||days.has(a.train_date))continue;history.push({id:'legacy:'+a.train_date,train_date:a.train_date,train_no:1,member_id:resolve(a.driver_name),vip_member_id:resolve(a.vip_name),source:a.source,slot:a.selection_label});}
 return {history,needsReconciliation:legacy.filter(a=>a.train_date>=EFFECTIVE_DATE),unlinked:history.filter(a=>a.id?.startsWith('legacy:')&&(!a.member_id||!a.vip_member_id))};
}
const roleId=(a,role)=>role==='conductor'?conductorOf(a):vipOf(a);
const activeMember=(m,date,exceptions=[])=>m&&!m.archived_at&&!m.departed&&!(exceptions.some(e=>e.member_id===m.id&&e.active&&e.scope==='all'&&/^No longer in UTW\b/i.test(e.reason||'')&&e.starts_on<=date&&e.ends_on>=date));
const r4Mode=(mode)=>mode==='r4';
// Category is the reward lane, not the train number, DS team or selection method.
// A Sunday save-week alternative still counts as VS. Historical categories are
// inferred from recorded labels/sources, never from the new weekday schedule.
function categoryOf(a){
 const date=dateOf(a),source=String(a.source??a.mode??'').toLowerCase(),label=String(a.slot??a.selection_label??'').toLowerCase();
 if(/never had|no train|r4 vote|participation/.test(label))return 'never';
 if(['ds','donations','never','r4','roulette','vs'].includes(source))return source;
 if(date>=EFFECTIVE_DATE&&source==='save'&&day(date)===0)return 'vs';
 if(date>=EFFECTIVE_DATE&&source==='manual'&&day(date)===0)return 'vs';
 if(/roulette|rylis.{0,3}choice/.test(label))return 'roulette';
 if(/donat|top donor/.test(label))return 'donations';
 if(/desert storm|\bds\b/.test(label))return 'ds';
 if(/never had|no train|r4 vote|participation/.test(label))return 'never';
 if(/\bvs\b/.test(label))return 'vs';
 if(/^r[45]\b/.test(label))return 'r4';
 return null;
}

const rankAllowed=(m,role)=>role!=='vip'||!(m.rank===1||m.rank==='R1'||m.rank==='r1');
// History includes all saved reservations, not just past dates; caller must provide
// complete five-week calendar/week records across seasons and confirmed canonical member IDs.
function eligibility({id,role,date,mode=scheduleFor(date),members,history=[],exceptions=[],excludeId=null,r4Ids=r4IdSet,reserved=[]}){
 const member=members.find(m=>m.id===id), reasons=[];
 if(!activeMember(member,date,exceptions))return ['Not an active UTW member'];
 if(member.train_benched)reasons.push('On the Choo Choo Timeout list');
 if(r4Ids.has(id)!==r4Mode(mode))reasons.push(r4Mode(mode)?'R4/5 members only':'R4/5 members may only take leadership trains');
 if(exceptions.some(e=>e.member_id===id&&e.active&&e.starts_on<=date&&e.ends_on>=date&&(e.scope==='all'||e.scope===mode||(['save','manual'].includes(mode)&&scheduleFor(date)==='vs'&&e.scope==='vs'))))reasons.push('Active selection exception');
 if(!rankAllowed(member,role))reasons.push('R1 members cannot be VIP passengers');
 if(member.inHive===false)reasons.push('Member is not inside the hive');
 if(reserved.includes(id))reasons.push('Already selected for a different seat today');
 for(const a of history){
  if(excludeId&&a.id===excludeId)continue;const d=dateOf(a);
  if(d===date&&(conductorOf(a)===id||vipOf(a)===id))reasons.push('Already assigned a seat on '+date);
  if(roleId(a,role)===id){
   const title=role==='conductor'?'Conductor':'VIP';
   if(d>=weekStart(date)&&d<=shift(weekStart(date),6))reasons.push(title+' already assigned on '+d+' in this server week');
   const category=categoryOf({source:mode,train_date:date});
   if(!r4Mode(mode)&&category&&categoryOf(a)===category&&d>=calendarStart(date)&&d<=calendarEnd(date))reasons.push(title+' already assigned in '+LABELS[category]+' on '+d+' in this five-week calendar');
  }
 }
 return [...new Set(reasons)];
}
const uniq=ids=>[...new Set(ids.filter(Boolean))];
function rankRows(rows=[]){
 const best=new Map(); for(const r of rows){const id=r.member_id??r.id, p=Number(r.points);if(id&&Number.isFinite(p)&&p>=0&&(!best.has(id)||p>best.get(id)))best.set(id,p);}
 return [...best].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([id])=>id);
}
function longestWait({members,history,date,vsRecordCounts={}}){
 const last=new Map();for(const a of history){const d=dateOf(a);if(d>date)continue;for(const id of [conductorOf(a),vipOf(a)])if(id&&(!last.has(id)||d>last.get(id)))last.set(id,d);}
 return members.slice().sort((a,b)=>Number(last.has(a.id))-Number(last.has(b.id))||(last.get(a.id)||'').localeCompare(last.get(b.id)||'')||(vsRecordCounts[b.id]||0)-(vsRecordCounts[a.id]||0)||String(a.display_name??a.name).localeCompare(String(b.display_name??b.name))||a.id.localeCompare(b.id)).map(idKey);
}
// Continue leadership rotation from all recorded calendars, not the double-train cutover.
// Conductors retain the existing round counts and oldest-seat tiebreaker.
// VIPs are ordered by their own last recorded leadership VIP seat, oldest first.
// Exclude vote/participation rewards and future reservations from priority.
function rotationOrder({date,history,role,order,activeIds,trainNo=1}){
 const prior=history.filter(a=>(dateOf(a)<date||dateOf(a)===date&&(slotOf(a)??1)<trainNo)&&categoryOf(a)==='r4');
 const last=new Map(),counts=new Map();
 for(const a of prior){
  const id=roleId(a,role),stamp=dateOf(a)+'/'+(slotOf(a)??1);
  if(!id)continue;
  if(dateOf(a)>=EFFECTIVE_DATE&&a.source==='r4')counts.set(id,(counts.get(id)||0)+1);
  if(!last.has(id)||stamp>last.get(id))last.set(id,stamp);
 }
 const candidates=order.filter(id=>activeIds.has(id));
 const byWait=(a,b)=>(last.get(a)||'').localeCompare(last.get(b)||'')||order.indexOf(a)-order.indexOf(b);
 // No linked VIP record means first priority. Conducting a train does not
 // reset VIP wait, and a new calendar or month does not reset history.
 if(role==='vip')return candidates.sort(byWait);
 return candidates.sort((a,b)=>(counts.get(a)||0)-(counts.get(b)||0)||byWait(a,b));
}
// Both primary suggestions and backups use the same ranking and rotation gates.
function rankedSeatIds({mode,slot,role,slots,date,history,members,exceptions=[],ranking=[],teamA=[],teamB=[],rotation=R4_ROSTER.map(x=>x.memberId),rosterIds=[],vsRecordCounts={},vipSkips=[],manualRanking=null}){
 const key=role==='conductor'?'member_id':'vip_member_id';
 const activeIds=new Set(members.filter(m=>activeMember(m,date,exceptions)&&!m.train_benched&&!exceptions.some(e=>e.member_id===m.id&&e.active&&e.starts_on<=date&&e.ends_on>=date&&['all','r4'].includes(e.scope))).map(idKey));
 const pool=rosterIds.length?members.filter(m=>rosterIds.includes(m.id)):members;
 const ranked=mode==='never'?longestWait({members:pool,history,date,vsRecordCounts}):['manual','save'].includes(mode)?uniq(manualRanking??[]):rankRows(ranking);
 const rotationHistory=[...history,...slots.filter(s=>!s.saved&&s.train_no<slot.train_no&&s[key]).map(s=>({train_date:date,source:'r4',train_no:s.train_no,[key]:s[key]}))];
 let ids=mode==='ds'?rankRows(slot.train_no===1?teamA:teamB):mode==='r4'?rotationOrder({date,history:rotationHistory,role,order:rotation,activeIds,trainNo:slot.train_no}):ranked;
 if(mode==='r4'&&role==='conductor'&&ids.length){
  const count=id=>rotationHistory.filter(a=>a.source==='r4'&&dateOf(a)>=EFFECTIVE_DATE&&(dateOf(a)<date||dateOf(a)===date&&(slotOf(a)??1)<slot.train_no)&&conductorOf(a)===id).length;
  const min=Math.min(...ids.map(count));ids=ids.filter(id=>count(id)===min);
 }
 if(role==='vip')ids=ids.filter(id=>!vipSkips.includes(id));
 return ids;
}
function backupCandidates({date,mode=scheduleFor(date),members,history=[],exceptions=[],r4Ids=r4IdSet,slots=[],trainNo,role,limit=3,...rankingOptions}){
 if(mode==='roulette'||!mode)return [];
 const slot=slots.find(s=>s.train_no===trainNo)||{train_no:trainNo};
 const reserved=slots.flatMap(s=>[s.member_id,s.vip_member_id]).filter(Boolean);
 const key=role==='conductor'?'member_id':'vip_member_id';
 const own=history.find(a=>dateOf(a)===date&&slotOf(a)===trainNo);
 const otherHistory=own?history.filter(a=>a!==own):history;
 const ids=rankedSeatIds({date,mode,members,history:otherHistory,exceptions,slot,role,slots,...rankingOptions});
 return ids.filter(id=>id!==slot[key]&&!eligibility({id,role,date,mode,members,history:otherHistory,exceptions,r4Ids,reserved}).length).slice(0,limit);
}

// Suggestion only; no save. Saved slots are preserved. For ranked modes both
// conductors are allocated first, VIPs restart at top of the original ranking.
// DS draws exclusively from each team's independent individual-score list.
function recommendDay({date,mode=scheduleFor(date),members,history=[],exceptions=[],r4Ids=r4IdSet,ranking=[],teamA=[],teamB=[],rotation=R4_ROSTER.map(x=>x.memberId),rosterIds=[],vsRecordCounts={},vipSkips=[],existing=[],manualRanking=null}){
 if(date<EFFECTIVE_DATE||!mode)throw Error('Use the historical Train Desk for pre-cutover dates');
 if(mode==='roulette')throw Error('Use the roulette draw workflow');
 const fixed=new Map(existing.map(a=>[slotOf(a),a]));
 const seen=new Set(existing.flatMap(a=>[conductorOf(a),vipOf(a)]).filter(Boolean));
 const skipped=[],slots=[1,2].map(n=>({train_no:n,team:mode==='ds'?(n===1?'A':'B'):null,member_id:conductorOf(fixed.get(n)??{}),vip_member_id:vipOf(fixed.get(n)??{}),saved:fixed.has(n)}));
 const base={date,mode,members,history,exceptions,r4Ids};
 const pick=(slot,role)=>{
  const key=role==='conductor'?'member_id':'vip_member_id';if(slot[key])return;
  // Do not mutate an already saved pair, even if an imported old row is incomplete.
  if(slot.saved)return;
  const ids=rankedSeatIds({date,mode,members,history,exceptions,ranking,teamA,teamB,rotation,rosterIds,vsRecordCounts,vipSkips,manualRanking,slot,role,slots});
  for(const id of ids){const reasons=eligibility({...base,id,role,reserved:[...seen]});if(reasons.length){skipped.push({id,train_no:slot.train_no,role,reasons});continue;}
   slot[key]=id;seen.add(id);break;}
 };
 for(const slot of slots)pick(slot,'conductor');for(const slot of slots)pick(slot,'vip');
 return {date,mode,slots,skipped,unfilled:slots.flatMap(s=>['member_id','vip_member_id'].filter(k=>!s[k]).map(k=>({train_no:s.train_no,role:k==='member_id'?'conductor':'vip'})))};
}
// Candidate pool: either all active eligible members or explicit checklist/names.
// Unknown and ambiguous names are never included by guess; IDs deduplicate entries.
function roulettePool({kind='all',selectedIds=[],typedNames=[],resolve=()=>null,role,date,members,history=[],exceptions=[],r4Ids=r4IdSet,reserved=[],excluded=[],vipSkips=[]}){
 const unknown=[],resolved=[];for(const name of typedNames){if(!String(name).trim())continue;const id=resolve(name);if(id)resolved.push(id);else unknown.push(name);}
 const raw=kind==='all'?members.map(idKey):uniq([...selectedIds,...resolved]);const rejected=[],eligible=[];
 for(const id of raw){const reasons=eligibility({id,role,date,mode:'roulette',members,history,exceptions,r4Ids,reserved});if(excluded.includes(id))reasons.push('Unavailable for this draw');if(role==='vip'&&vipSkips.includes(id))reasons.push('VIP skipped for this week');if(reasons.length)rejected.push({id,reasons});else eligible.push(id);}
 return {eligible,rejected,unknown};
}
const ROULETTE_SEQUENCE=Object.freeze([{train_no:1,role:'conductor'},{train_no:1,role:'vip'},{train_no:2,role:'conductor'},{train_no:2,role:'vip'}]);
// Uniform random index from cryptographic rejection sampling, independent of UI animation.
function uniformIndex(n,randomBytes=()=>globalThis.crypto.getRandomValues(new Uint32Array(1))[0]){
 if(!Number.isSafeInteger(n)||n<1||n>0x100000000)throw Error('Invalid pool size');const cutoff=Math.floor(0x100000000/n)*n;let x;do{x=randomBytes();}while(x>=cutoff);return x%n;
}
function drawWinner({eligible,randomIndex=uniformIndex}){const ids=uniq(eligible);return ids.length?ids[randomIndex(ids.length)]:null;}
function recordDraw({date,train_no,role,pool,winner,previousWinner=null,reason='',actor='offline-preview',at=new Date().toISOString()}){
 if(![1,2].includes(train_no)||!['conductor','vip'].includes(role))throw Error('Invalid seat');
 if(previousWinner&&!reason.trim())throw Error('A redraw requires a reason');
 if(!winner||!pool.includes(winner))throw Error('Winner must be in the eligible pool');
 if(previousWinner===winner)throw Error('Unavailable winner cannot be redrawn');
 return {date,train_no,role,pool:uniq(pool),winner,previousWinner,reason:reason.trim(),actor,at};
}
// Public member endpoint must use this filtering BEFORE sending JSON to browsers.
function publicTrainRows(rows,today){return rows.filter(a=>dateOf(a)<=today).map(a=>({date:dateOf(a),train_no:slotOf(a)??1,slot:a.slot,source:a.source,conductorName:a.conductorName,vipName:a.vipName,season:a.season,stage:a.stage}));}
function calendarSlots(date,rows,today){const count=date>=EFFECTIVE_DATE?2:1;return Array.from({length:count},(_,i)=>{const no=i+1;const row=date<=today?rows.find(a=>dateOf(a)===date&&(slotOf(a)??1)===no):null;return {train_no:no,label:date>=EFFECTIVE_DATE?LABELS[scheduleFor(date)]:null,assignment:row??null,status:row?'Assigned':'Pending Assignment'};});}

// Validate a complete prospective ledger under the confirmed rules. Use inside a
// serialized transaction; validate edited rows against all other reservations.
function validateAssignment({assignment,mode=assignment.source,members,history,exceptions=[],r4Ids=r4IdSet}){
 const date=dateOf(assignment), no=slotOf(assignment), errors=[];
 if(!isValidDate(date)||date<EFFECTIVE_DATE||![1,2].includes(no))return ['Invalid new-system train date or number'];
 if(mode!==scheduleFor(date)&&!(scheduleFor(date)==='vs'&&['manual','save'].includes(mode)))errors.push('Train category must match the approved weekly schedule');
 const c=conductorOf(assignment),v=vipOf(assignment);
 if(!c||!v||c===v)errors.push('Select two different eligible people');
 const other=history.filter(a=>!assignment.id||a.id!==assignment.id);
 if(other.some(a=>dateOf(a)===date&&slotOf(a)===no))errors.push('Train '+no+' is already saved');
 for(const [id,role] of [[c,'conductor'],[v,'vip']])if(id)errors.push(...eligibility({id,role,date,mode,members,history:other,exceptions,r4Ids}).map(e=>role+': '+e));
 if(mode==='r4'){
  const active=members.filter(m=>activeMember(m,date,exceptions)&&r4Ids.has(m.id)&&!m.train_benched&&!exceptions.some(e=>e.member_id===m.id&&e.active&&e.starts_on<=date&&e.ends_on>=date&&['all','r4'].includes(e.scope))).map(idKey);
  const prior=other.filter(a=>a.source==='r4'&&dateOf(a)>=EFFECTIVE_DATE&&(dateOf(a)<date||dateOf(a)===date&&(slotOf(a)??1)<no));
  const count=id=>prior.filter(a=>conductorOf(a)===id).length;
  if(active.length&&active.includes(c)&&count(c)>Math.min(...active.map(count)))errors.push('Leadership conductor rotation conflict: eligible leaders with fewer turns take priority');
 }
 return [...new Set(errors)];
}

return {EFFECTIVE_DATE,R4_ROSTER,SCHEDULE,LABELS,shift,day,weekStart,calendarStart,calendarEnd,serverToday,isValidDate,scheduleFor,sourceWeek,makeNameResolver,mergeHistory,categoryOf,eligibility,rankRows,longestWait,rotationOrder,recommendDay,backupCandidates,roulettePool,ROULETTE_SEQUENCE,uniformIndex,drawWinner,recordDraw,publicTrainRows,calendarSlots,validateAssignment};})();

const desk=document.getElementById('double-train-desk');
const embedded=desk.dataset.embedded==='1';
const $=id=>desk.querySelector('#'+(embedded?'double-':'')+id);
const el=(tag,content='',cls='')=>{const e=document.createElement(tag);e.textContent=content;if(cls)e.className=cls;return e};
const query=new URLSearchParams(location.search),connected=embedded||query.get('connected')==='1',sampleNames=['Alex','Bailey','Casey','Drew','Emery','Finley','Gray','Harper','Indigo','Jules','Kai','Lane','Morgan','Nico','Oakley','Parker','Quinn','Reese','Sage','Taylor'];
let members=[...sampleNames.map((display_name,i)=>({id:'demo-'+i,display_name,rank:3,inHive:true})),...t.R4_ROSTER.map(x=>({id:x.memberId,display_name:x.label,rank:4,inHive:true}))];
let rank=sampleNames.map((_,i)=>({id:'demo-'+i,points:10000-i*210})),history=[{id:'old',train_date:'2026-12-03',member_id:'demo-0',vip_member_id:'demo-3',source:'donations'}],context=null,sampleExceptions=[],thp=new Map(),loading=false,busy=false,seq=0,editing=new Set(),drafts=new Map(),unavailable=new Map(),resolve=t.makeNameResolver(members,[{alias:'ALEX!',member_id:'demo-0'}]);
const date=()=>$('date').value,mode=()=>$('mode').value,name=id=>members.find(m=>m.id===id)?.display_name||'Unassigned',live=()=>connected&&context?.writable===true,leaderIds=()=>new Set(connected?context?.r4MemberIds||[]:t.R4_ROSTER.map(x=>x.memberId)),rotation=()=>[...leaderIds()];
const seatKey=(n,role)=>date()+'/'+n+'/'+role,trainKey=n=>date()+'/'+n;
const savedFor=n=>history.find(a=>a.train_date===date()&&a.train_no===n);
const selected=(n,role)=>!editing.has(trainKey(n))&&savedFor(n)?savedFor(n)[role==='vip'?'vip_member_id':'member_id']:drafts.get(seatKey(n,role))||null;
function set(n,role,id){if(id)drafts.set(seatKey(n,role),id);else drafts.delete(seatKey(n,role));}
const reserved=(n,role)=>[1,2].flatMap(i=>['conductor','vip'].filter(r=>i!==n||r!==role).map(r=>selected(i,r))).filter(Boolean);
const status=message=>$('notice').textContent=message;
const skipKey=()=> 'utw-double-train-vip-skip:'+(connected?'live:':'sample:')+t.weekStart(date());
function skipIds(){try{return JSON.parse(localStorage.getItem(skipKey())||'[]')}catch{return []}}
function toggleSkip(id,checked){const a=new Set(skipIds());if(checked)a.add(id);else a.delete(id);try{localStorage.setItem(skipKey(),JSON.stringify([...a]))}catch{}}
const extra=()=>({exceptions:connected?(context?.exceptions||[]):sampleExceptions,r4Ids:leaderIds(),rotation:rotation(),rosterIds:context?.rosterIds||[],vsRecordCounts:context?.vsRecordCounts||{},vipSkips:skipIds()});
const chosenModes=new Map(),tieOrders=new Map();
function setupModes(){const s=t.scheduleFor(date());$('mode').replaceChildren(new Option(t.LABELS[s],s));if(s==='vs'){ $('mode').append(new Option('VS Save Contest (Days 2–4)','save'),new Option('R4-approved alternative (manual)','manual'));const existing=history.find(a=>a.train_date===date()&&/VS Save Contest|save-week alternative/i.test(a.slot||''));$('mode').value=chosenModes.get(date())||(existing?(/VS Save Contest/i.test(existing.slot||'')?'save':'manual'):'vs');}}
async function post(body){const response=await fetch('/api/r4-stats',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});const data=await response.json().catch(()=>({error:'Unexpected server response'}));if(!response.ok||data.error)throw Error(data.error||'Save failed');return data;}
function buildChecks(){const box=$('checks');box.replaceChildren();for(const m of members){if(m.archived_at||leaderIds().has(m.id))continue;const label=el('label'),input=el('input');input.type='checkbox';input.value=m.id;label.append(input,document.createTextNode(m.display_name));box.append(label);}}
async function loadContext(){
 if(!connected)return;
 const token=++seq;loading=true;$('data-status').textContent='Loading authenticated Hub data…';render();
 try{
  const kind=t.scheduleFor(date()),q=new URLSearchParams({train_advice:'1',double_train:'1',date:date(),mode:kind==='roulette'?'manual':kind,ds_team:'a',vip_mode:'weekly',season:'post-s5'});if(mode()==='save')q.set('save_contest','1');
  const res=await fetch('/api/r4-stats?'+q,{credentials:'same-origin',cache:'no-store'});
  const data=await res.json().catch(()=>({error:'Sign in to the R4 Hub first'}));
  if(!res.ok||!Array.isArray(data.members)||!Array.isArray(data.awards))throw Error(data.error||'R4 data is unavailable');
  if(token!==seq)return;context=data;members=data.members;history=data.awards;rank=data.scoreboard||[];resolve=t.makeNameResolver(members,data.aliases);buildChecks();
  $('data-status').textContent=live()?'Live R4 Train Desk. Confirm before saving.':'Connected read-only preview. Saves stay in this browser.';
  $('feed').textContent=(data.scoreDate?'Score week: '+data.scoreDate+' · ':'')+(data.scoreSourceNote||'')+(kind==='ds'&&(data.dsTeamReports||[]).length?' Team reports: '+data.dsTeamReports.map(x=>x.team.toUpperCase()+' '+x.event_date).join(', '):'');
  try{const h=await fetch('/api/r4-stats?member_thp=1&date='+t.serverToday(),{credentials:'same-origin',cache:'no-store'});if(h.ok){const j=await h.json();if(token===seq)thp=new Map((j.mapped||[]).map(x=>[x.member_id,x]));}}catch{}
 }catch(e){if(token===seq){context=null;members=[];history=[];rank=[];buildChecks();$('data-status').textContent='Connected data unavailable. Sign in through R4 Command Centre or use sample mode.';status(e.message);}}
 finally{if(token===seq){loading=false;const before=mode();setupModes();render();if(before!==mode()&&mode()==='save'&&context&&!context.saveContest)void loadContext();}}
}

function contestReport(){
 if(connected)return context?.saveContest||null;
 return {...saveContestStandings(members.filter(m=>!leaderIds().has(m.id)).flatMap((m,i)=>[2,3,4].map(day=>({member_id:m.id,day_number:day,points:7200000+(day===2?(i===1?-1:1)*Math.floor((i+1)/2)*15000:0)})))),sources:{2:'Sample',3:'Sample',4:'Sample'},unmatched:[],warnings:[],week:t.sourceWeek(date(),'save')};
}
function contestKey(report){return date()+'|'+JSON.stringify(report.standings.map(r=>[r.member_id,r.day2,r.day3,r.day4]));}
function contestRanking(){
 const report=contestReport();if(!report||report.missingDays.length)return [];
 const rolled=tieOrders.get(contestKey(report));
 const byId=new Map(report.standings.map(r=>[r.member_id,r]));
 return report.tieOrder?report.tieOrder.map(id=>byId.get(id)).filter(Boolean):rolled||report.standings;
}
function unresolvedTies(){const r=contestReport();return r&&!r.missingDays.length&&!r.tieOrder&&!tieOrders.has(contestKey(r))&&r.standings.some((x,i)=>i&&x.distance===r.standings[i-1].distance);}
function renderContest(){
 const panel=$('save-contest');panel.hidden=mode()!=='save';if(panel.hidden)return;
 const report=contestReport(),box=$('save-standings');box.replaceChildren();
 const info=$('save-info'),roll=$('save-roll'),manual=$('save-manual');
 if(!report){info.textContent=loading?'Loading daily scores…':'No contest data loaded. Refresh or use the manual alternative.';roll.disabled=true;manual.disabled=true;return;}
 const missing=report.missingDays;
 const tied=unresolvedTies();
 info.textContent='Target 21,600,000 · '+report.week+' · '+[2,3,4].map(d=>'Day '+d+': '+(report.sources[d]||'not uploaded')).join(' · ')+'. '+report.standings.length+' complete entries; '+report.incomplete.length+' incomplete entries excluded.'+(missing.length?' Missing Day '+missing.join(', ')+' scores. No automatic winners.':'')+(tied?' Resolve exact ties with roulette or record the in-game result before suggesting winners.':'')+(report.warnings?.length?' '+report.warnings.join('; ')+'.':'')+(report.unmatched?.length?' Unmatched names: '+report.unmatched.join(', '):'');
 roll.disabled=manual.disabled=loading||busy||!tied||!!missing.length;
 if(tied&&!busy){const first=saveTieGroups(report.standings)[0];if(first?.length)paint(first.map(r=>r.member_id),$('save-wheel'));}
 const table=el('table');table.style.cssText='width:100%;font-size:12px;text-align:left;border-collapse:collapse;';const head=el('tr');for(const label of ['#','Member','Day 2','Day 3','Day 4','Total','Difference'])head.append(el('th',label));table.append(head);
 const ranked=contestRanking(),fmt=n=>n.toLocaleString('en-US');
 for(const [i,r] of ranked.entries()){
  const row=el('tr'),tie=tied&&ranked.some(x=>x.member_id!==r.member_id&&x.distance===r.distance);
  const cells=[tie?'Tie':String(i+1),name(r.member_id),fmt(r.day2),fmt(r.day3),fmt(r.day4),fmt(r.total),fmt(r.distance)];
  for(const v of cells){const cell=el('td',v);cell.style.cssText='padding:6px;border-bottom:1px solid #b6bca4;';row.append(cell);}table.append(row);
 }
 if(ranked.length)box.append(table);
 if(report.incomplete.length){const detail=el('details'),summary=el('summary','Incomplete entries');detail.append(summary);for(const r of report.incomplete)detail.append(el('p',name(r.member_id)+': missing Day '+r.missing.join(', '),'muted'));box.append(detail);}
}


async function resolveSaveTies(manual=false){
 const report=contestReport();if(busy||loading||!report||report.missingDays.length||!unresolvedTies())return;
 const groups=saveTieGroups(report.standings),canvas=$('save-wheel'),out=$('save-result');let order;
 if(manual){
  order=report.standings.map(r=>r.member_id);
  for(const group of groups){
   const result=prompt('Enter the in-game finishing order for this tie (closest difference '+group[0].distance.toLocaleString('en-US')+'). Use one name per line, best first.',group.map(r=>name(r.member_id)).join('\n'));
   if(result===null)return;
   const ids=result.split(/[\n,]+/).map(s=>resolve(s.trim())).filter(Boolean);
   if(ids.length!==group.length||new Set(ids).size!==group.length||ids.some(id=>!group.some(r=>r.member_id===id))){status('Enter every tied member exactly once. No changes were saved.');return;}
   order.splice(order.indexOf(group[0].member_id),group.length,...ids);
  }
  if(!validateSaveTieOrder(report.standings,order)){status('Invalid tied member order.');return;}
 }
 busy=true;render();
 try{
  if(live()){
   const result=await post({action:manual?'vs_save_tie_manual':'vs_save_tie_roulette',date:date(),fingerprint:report.fingerprint,...(manual?{order}:{})});
   if(!validateSaveTieOrder(report.standings,result.tieOrder)||result.fingerprint!==report.fingerprint)throw Error('Tie result was not confirmed');
   order=result.tieOrder;
  }else if(!manual){order=rouletteSaveTies(report.standings,n=>t.uniformIndex(n)).map(r=>r.member_id);}
  if(!manual){
   for(const group of groups){
    const pool=group.map(r=>r.member_id),ordered=order.filter(id=>pool.includes(id)),winner=ordered[0];
    canvas.style.transition='none';canvas.style.transform='rotate(0deg)';paint(pool,canvas);out.textContent='Spinning for '+pool.map(name).join(', ')+'…';
    void canvas.offsetWidth;const angle=360*4+360-(pool.indexOf(winner)+0.5)*360/pool.length;
    canvas.style.transition='transform 1.2s cubic-bezier(.12,.75,.12,1)';canvas.style.transform='rotate('+angle+'deg)';
    await new Promise(resolve=>setTimeout(resolve,1250));out.textContent='Tie order: '+ordered.map(name).join(' → ');
   }
  }
  const byId=new Map(report.standings.map(r=>[r.member_id,r]));
  if(live())report.tieOrder=order;else tieOrders.set(contestKey(report),order.map(id=>byId.get(id)));
  out.textContent=groups.map(g=>order.filter(id=>g.some(r=>r.member_id===id)).map(name).join(' → ')).join(' · ');
  status((manual?'In-game result recorded.':'Roulette ties resolved.')+(live()?' Saved in the audit log.':''));
 }catch(e){status(e.message)}finally{busy=false;render();}
}

function rankingInput(){
 const team=k=>connected?(context?.dsTeamReports||[]).find(x=>x.team===k)?.rows||[]:rank.filter((_,i)=>i%2===(k==='a'?0:1));
 return {date:date(),mode:mode(),members,history,ranking:rank,teamA:team('a'),teamB:team('b'),manualRanking:mode()==='save'?contestRanking().map(r=>r.member_id):$('alternative').value.split(/[,\n]+/).map(resolve).filter(Boolean),...extra()};
}
function advice(){return t.recommendDay({...rankingInput(),existing:history.filter(a=>a.train_date===date()&&a.train_no)});}
function renderBackups(n,role){
 const panel=el('details','','dt-seat-backups');
 const input=rankingInput(),slots=[1,2].map(train_no=>({train_no,member_id:selected(train_no,'conductor'),vip_member_id:selected(train_no,'vip'),saved:!!savedFor(train_no)&&!editing.has(trainKey(train_no))}));
 const ids=t.backupCandidates({...input,slots,trainNo:n,role,limit:3});
 if(!ids.length)return el('small','No eligible backups','dt-backup-empty muted');
 const summary=el('summary',ids.length+' eligible backup'+(ids.length===1?'':'s'),'dt-backup-heading');
 panel.append(summary);
 const list=el('div','','dt-backup-list');panel.append(list);
 const ctx=input.mode==='never'?lastTrainContext():null;
 const scoreRows=input.mode==='ds'?(n===1?input.teamA:input.teamB):['vs','donations'].includes(input.mode)?input.ranking:[];
 const scoreMap=new Map();for(const r of scoreRows){const id=r.member_id??r.id,p=Number(r.points);if(Number.isFinite(p)&&(!scoreMap.has(id)||p>scoreMap.get(id)))scoreMap.set(id,p);}
 const scoreText=id=>{if(scoreMap.has(id))return scoreMap.get(id).toLocaleString()+' pts';if(input.mode==='save'){const x=contestRanking().find(r=>r.member_id===id);return x?'Diff '+Number(x.distance).toLocaleString():'';}if(ctx)return lastTrainLabel(id,ctx);return '';};
 for(const [i,id] of ids.entries()){
  const button=el('button','','dt-backup-choice');button.type='button';button.disabled=busy||loading;button.title='Select '+name(id)+' as '+role+' for Train '+n+' (not saved)';
  button.append(el('span',(i+1)+'. '+name(id)),el('small',scoreText(id)));
  button.onclick=()=>{if(busy||loading||eligibility(n,role,id).length)return;set(n,role,id);panel.open=false;status('Backup selected for Train '+n+'. Review and save when ready.');render();};
  list.append(button);
 }
 return panel;
}
function suggest(announce=true){
 if(loading||busy||mode()==='roulette'||connected&&!context)return;
 if(mode()==='save'&&(!contestRanking().length||unresolvedTies())){if(announce)status('Complete all three contest days and resolve any exact ties before selecting winners.');return;}
 const a=advice();for(const s of a.slots)if(!s.saved&&!editing.has(trainKey(s.train_no))){set(s.train_no,'conductor',s.member_id);set(s.train_no,'vip',s.vip_member_id);}
 const box=$('reasons');box.replaceChildren();for(const s of a.skipped)box.append(el('div',name(s.id)+' · '+s.role+': '+s.reasons.join('; ')));
 if(announce)status(a.unfilled.length?'Some seats are unfilled. Review the eligible members or leave pending.':'Recommendations ready for review.');render();
}
function eligibility(n,role,id){return t.eligibility({id,role,date:date(),mode:mode(),members,history,excludeId:savedFor(n)?.id,reserved:reserved(n,role),...extra()});}
function displayTime(n){return n===1?'00:00 ST':'12:00 ST'}
async function save(n){
 if(busy||loading||connected&&!context)return;
 const old=savedFor(n),d=date(),c=selected(n,'conductor'),v=selected(n,'vip'),m=mode();
 if(m==='save'&&(!contestRanking().length||unresolvedTies()||![c,v].every(id=>contestRanking().some(r=>r.member_id===id)))){status('Select two complete contest entrants after resolving ties, or use the manual alternative.');return;}
 const assignment={id:old?.id||null,train_date:d,train_no:n,source:m,slot:'Train '+n,member_id:c,vip_member_id:v};
 const errors=t.validateAssignment({assignment,members,history,...extra()});
 if(errors.length){status(errors.join(' · '));return;}
 let reason='';
 if(old){reason=prompt('Reason for changing Train '+n+' (for the audit log):')?.trim()||'';if(!reason)return;}
 if(m==='save'){const a=contestRanking(),note=[c,v].map(id=>{const x=a.find(r=>r.member_id===id);return name(id)+' #'+(a.indexOf(x)+1)+' total '+x.total+' diff '+x.distance;}).join('; ');reason=[reason,'VS Save Contest: '+note].filter(Boolean).join(' | ').slice(0,200);}
 if(!confirm('Confirm '+name(c)+' as conductor and '+name(v)+' as VIP for Train '+n+' at '+displayTime(n)+'. Both are inside the hive, rank eligible and available.'))return;
 busy=true;render();
 try{
  if(live()){
   const result=await post({action:'double_train_save',id:old?.id||null,previous_conductor:old?.member_id||null,previous_vip:old?.vip_member_id||null,train_date:d,train_no:n,mode:m,member_id:c,vip_member_id:v,confirmed_hive_rank:true,reason});
   if(!result.row)throw Error('Server did not confirm the assignment');
   history=history.filter(a=>a.id!==old?.id);history.push({...result.row,train_no:n});
  }else{history=history.filter(a=>a.id!==old?.id);history.push({...assignment,id:old?.id||'demo:'+d+'/'+n});}
  editing.delete(trainKey(n));set(n,'conductor',null);set(n,'vip',null);status('Train '+n+' '+(live()?'saved to UTW Hub.':'saved in this sandbox only.'));if(embedded&&live())document.dispatchEvent(new CustomEvent('utw-double-train-saved',{detail:{date:d}}));
 }catch(e){status(e.message)}finally{busy=false;render();}
 if(mode()!=='roulette')suggest(false);
}
async function remove(n){
 const old=savedFor(n);if(!old||busy||loading)return;
 const reason=prompt('Reason for removing Train '+n+':')?.trim();if(!reason)return;
 busy=true;render();
 try{if(live())await post({action:'double_train_delete',id:old.id,previous_conductor:old.member_id,previous_vip:old.vip_member_id,train_date:date(),train_no:n,mode:mode(),reason});history=history.filter(a=>a.id!==old.id);editing.delete(trainKey(n));set(n,'conductor',null);set(n,'vip',null);status('Train '+n+' removed.');if(embedded&&live())document.dispatchEvent(new CustomEvent('utw-double-train-saved',{detail:{date:date()}}));}catch(e){status(e.message)}finally{busy=false;render();}
 if(mode()!=='roulette')suggest(false);
}
function edit(n){const a=savedFor(n);if(!a)return;set(n,'conductor',a.member_id);set(n,'vip',a.vip_member_id);editing.add(trainKey(n));render();}
function renderQuickWeek(){
 const nav=$('quick-week');if(!nav)return;
 nav.replaceChildren();
 const start=t.weekStart(date()),end=t.shift(start,6);
 const selectDate=d=>{if(busy||loading||d<t.EFFECTIVE_DATE)return;$('date').value=d;void $('date').onchange();};
 const controls=el('div','','dt-week-controls');
 const prev=el('button','Previous week'),next=el('button','Next week');
 for(const button of [prev,next]){button.type='button';button.disabled=busy||loading;}
 prev.disabled=prev.disabled||t.shift(start,-7)<t.EFFECTIVE_DATE;
 prev.onclick=()=>selectDate(t.shift(start,-7));next.onclick=()=>selectDate(t.shift(start,7));
 controls.append(prev,el('strong',start+' to '+end),next);nav.append(controls);
 const days=el('div','','dt-week-days');
 for(let i=0;i<7;i++){
  const d=t.shift(start,i),button=el('button',['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]+' '+d.slice(5),'dt-week-day');
  button.type='button';button.disabled=busy||loading||d<t.EFFECTIVE_DATE;
  button.setAttribute('aria-pressed',String(d===date()));button.onclick=()=>selectDate(d);days.append(button);
 }
 nav.append(days);
}
function render(){
 renderQuickWeek();
 const box=$('trains');box.replaceChildren();const count=[1,2].filter(n=>savedFor(n)).length;
 $('summary').textContent=(t.LABELS[mode()]||'')+' · '+count+' / 2 trains saved'+(live()?'':' (sandbox)');
 $('roulette').hidden=mode()!=='roulette';$('recommend').disabled=loading||busy||mode()==='roulette'||connected&&!context||mode()==='save'&&(!contestRanking().length||unresolvedTies());$('date').disabled=busy;$('mode').disabled=busy||loading;$('rotation').disabled=busy||loading||connected&&!context;$('alternative').disabled=mode()!=='manual';
 for(const n of [1,2]){
  const old=savedFor(n),isEdit=editing.has(trainKey(n)),card=el('article','','seat');
  card.append(el('h3','Train '+n+' · '+displayTime(n)+(mode()==='ds'?' · Team '+(n===1?'A':'B'):'')),el('div',old&&!isEdit?'Assigned':isEdit?'Editing saved train':'Pending Assignment','tag'));
  for(const role of ['conductor','vip']){
   const label=el('label',role==='vip'?'VIP':'Conductor'),select=el('select');select.setAttribute('aria-label','Train '+n+' '+role);select.append(new Option('Choose eligible member',''));
   const current=selected(n,role);
   const ctx=mode()==='never'?lastTrainContext():null;
   const order=ctx?t.longestWait({members,history,date:date(),vsRecordCounts:extra().vsRecordCounts}).map(id=>members.find(m=>m.id===id)).filter(Boolean):members.slice().sort((a,b)=>a.display_name.localeCompare(b.display_name));
   for(const m of order)if(!eligibility(n,role,m.id).length||m.id===current)select.append(new Option(m.display_name+(ctx?' · '+lastTrainLabel(m.id,ctx):''),m.id));
   select.value=current||'';select.disabled=busy||loading||!!old&&!isEdit||connected&&!context;select.onchange=()=>{set(n,role,select.value);render();};label.append(select);card.append(label);
   if(mode()!=='roulette'&&!loading&&(!connected||context)&&(!old||isEdit)&&current&&(mode()!=='save'||contestRanking().length&&!unresolvedTies()))card.append(renderBackups(n,role));
  }
  const c=thp.get(selected(n,'conductor')),v=thp.get(selected(n,'vip'));
  card.append(el('p',c&&v?'VIP role: '+(Number(c.thp)>Number(v.thp)?'Special Guest':Number(c.thp)<Number(v.thp)?'Guest Defender':'Equal THP')+' · latest recorded THP':'Guest role: latest THP unavailable for this pair','muted'));
  const b=el('button',old&&!isEdit?'Edit Train '+n:'Save Train '+n,'primary');b.disabled=busy||loading||connected&&!context;b.onclick=()=>old&&!isEdit?edit(n):save(n);card.append(b);
  if(isEdit){const cancel=el('button','Cancel edit');cancel.onclick=()=>{editing.delete(trainKey(n));set(n,'conductor',null);set(n,'vip',null);render()};card.append(cancel);}
  if(old&&!isEdit){const rm=el('button','Remove assignment');rm.disabled=busy||loading;rm.onclick=()=>remove(n);card.append(rm);}
  box.append(card);
 }
 renderWeek();renderPublic();renderWeeklyExclusions();renderSkips();renderContest();if(mode()==='roulette')updatePool();
}
async function assignWeek(){
 if(!live()||busy||loading)return;
 if(!confirm('Assign all open train seats for '+t.weekStart(date())+' using the VS, donation and DS results from the completed score week ending the day before this Sunday? Confirm candidates are available, in hive, and rank eligible. Existing trains will not be replaced.'))return;
 const output=$('week-result');busy=true;render();output.textContent='Assigning weekly trains…';
 try{
  const result=await post({action:'assign_train_week',week:t.weekStart(date()),saveWeek:$('save-week').checked,vipSkips:skipIds()});
  await loadContext();
  output.replaceChildren(el('p',result.assigned+' trains assigned for '+result.week+' to '+t.shift(result.week,6)+'. Score week: '+result.scoreWeek+' to '+t.shift(result.scoreWeek,5)+'.'));
  for(const item of result.pending||[])output.append(el('p',item.date+' · Train '+item.train_no+' pending: '+item.reason,'muted'));
  for(const item of result.issues||[])output.append(el('p',item,'muted'));
 }catch(e){output.textContent=e.message;}finally{busy=false;render();}
}
if($('assign-week'))$('assign-week').onclick=assignWeek;
document.addEventListener('r4:roster-changed',()=>{if(connected&&context)void loadContext();});
let renderedWeek=null;
function renderWeek(){const w=t.weekStart(date());if($('save-week')&&context&&renderedWeek!==w){renderedWeek=w;$('save-week').checked=history.some(a=>a.train_date===w&&/VS Save Contest/i.test(a.slot||''));}if($('assign-week'))$('assign-week').disabled=!live()||busy||loading;const box=$('week');box.replaceChildren();for(let i=0;i<7;i++){const d=t.shift(t.weekStart(date()),i);if(d<t.EFFECTIVE_DATE)continue;const card=el('article','','seat');card.append(el('h3',d+' · '+t.LABELS[t.scheduleFor(d)]));for(const n of [1,2]){const a=history.find(x=>x.train_date===d&&x.train_no===n);card.append(el('p',displayTime(n)+' · '+(a?name(a.member_id)+' / '+name(a.vip_member_id):'Pending Assignment'),'muted'));}const b=el('button','Plan date');b.disabled=busy||loading;b.onclick=async()=>{$('date').value=d;setupModes();status('');await loadContext();render();document.dispatchEvent(new CustomEvent('r4:focus',{detail:{focus:'train-assign'}}));};card.append(b);box.append(card);}}
function renderPublic(){const box=$('public');box.replaceChildren();const rows=history.map(a=>({...a,conductorName:name(a.member_id),vipName:name(a.vip_member_id)}));for(const s of t.calendarSlots(date(),rows,$('publicdate').value)){const card=el('article','','seat');card.append(el('h3','Train '+s.train_no+' · '+displayTime(s.train_no)),el('p',s.assignment?s.assignment.conductorName+' / '+s.assignment.vipName:'Pending Assignment','muted'));box.append(card);}}
// History is already merged across legacy calendars and current awards by the API.
// Display only recorded seats through today (or an earlier selected date), not future bookings.
function lastTrainSeats(rows,asOf){
 const latest=new Map();
 for(const a of rows){
  const d=a.train_date??a.date;if(!d||d>asOf)continue;
  for(const [id,role] of [[a.member_id??a.conductorId,'conductor'],[a.vip_member_id??a.vipId,'vip']]){
   if(!id)continue;
   const current=latest.get(id)||{conductor:null,vip:null,date:null};
   if(!current[role]||d>current[role])current[role]=d;
   if(!current.date||d>current.date)current.date=d;
   latest.set(id,current);
  }
 }
 return latest;
}
function lastTrainContext(){
 const today=t.serverToday(),asOf=date()<today?date():today;
 return {asOf,latest:lastTrainSeats(history,asOf)};
}
function dateWait(d,asOf){
 if(!d)return 'No linked record';
 const days=Math.round((Date.parse(asOf+'T00:00:00Z')-Date.parse(d+'T00:00:00Z'))/86400000);
 return d+' ('+(days===0?'today':days+'d ago')+')';
}
function lastTrainLabel(id,ctx){
 const last=ctx.latest.get(id)||{};
 return 'Conductor: '+dateWait(last.conductor,ctx.asOf)+' · VIP: '+dateWait(last.vip,ctx.asOf);
}
const exclusionPrefix='Train Desk weekly exclusion: ';
const bounds=()=>({start:t.weekStart(date()),end:t.shift(t.weekStart(date()),6)});
function weeklyExclusions(){const {start,end}=bounds();return extra().exceptions.filter(e=>e.active&&e.scope==='all'&&e.starts_on<=end&&e.ends_on>=start);}
const excludedFor=id=>weeklyExclusions().find(e=>e.member_id===id);
const canExclude=()=>!busy&&!loading&&(!connected||live());
async function changeExclusion(id,reason='',restore=null){
 if(!canExclude()||!id||restore&&!String(restore.reason).startsWith(exclusionPrefix)||!restore&&excludedFor(id))return;
 const {start,end}=bounds(),entry={member_id:id,scope:'all',starts_on:start,ends_on:end,reason:exclusionPrefix+(reason.trim()||'R4 weekly selection decision').slice(0,250)};
 busy=true;render();
 try{
  if(live()){
   if(restore)await post({action:'clear_exception',id:restore.id});
   else await post({action:'exception',...entry});
   await loadContext();
   if(!context)throw Error('Change sent but refresh failed. Reopen the desk to verify.');
  }else if(restore)sampleExceptions=sampleExceptions.filter(e=>e.id!==restore.id);
  else sampleExceptions.push({...entry,id:'sample:'+id+':'+start,active:true});
  if(!restore)for(const n of [1,2])if(!savedFor(n)&&!editing.has(trainKey(n)))for(const role of ['conductor','vip'])if(selected(n,role)===id)set(n,role,null);
  status(name(id)+(restore?' restored to normal eligibility.':' excluded from both train roles this server week.'));
 }catch(e){status(e.message)}finally{busy=false;render();}
 if(mode()!=='roulette')suggest(false);
}
function renderWeeklyExclusions(){
 const select=$('weekly-exclude-member'),reason=$('weekly-exclude-reason'),button=$('weekly-exclude-add'),box=$('weekly-exclude-list');
 const current=select.value,items=weeklyExclusions(),blocked=new Set(items.map(e=>e.member_id)),{start,end}=bounds();
 $('weekly-exclude-summary').textContent='Weekly exclusions · '+blocked.size+' member'+(blocked.size===1?'':'s')+' · '+start+' to '+end;
 select.replaceChildren(new Option('Choose a member',''));
 for(const m of members.filter(m=>!m.archived_at&&!m.departed&&!blocked.has(m.id)).sort((a,b)=>a.display_name.localeCompare(b.display_name)))select.append(new Option(m.display_name,m.id));
 if([...select.options].some(o=>o.value===current))select.value=current;
 select.disabled=reason.disabled=!canExclude();button.disabled=!canExclude()||!select.value;select.onchange=()=>{button.disabled=!canExclude()||!select.value;};
 button.onclick=()=>{const id=select.value,why=reason.value;reason.value='';void changeExclusion(id,why);};
 box.replaceChildren();if(!items.length)box.append(el('p','No all-train exclusions for this week.','muted'));
 for(const e of items){
  const row=el('div','','dt-exclusion-row');
  const txt=el('span',name(e.member_id)+' · '+String(e.reason||'').replace(exclusionPrefix,''));txt.style.overflowWrap='anywhere';row.append(txt);
  if(String(e.reason).startsWith(exclusionPrefix)){const b=el('button','Restore');b.type='button';b.className='dt-candidate-action';b.disabled=!canExclude();b.onclick=()=>void changeExclusion(e.member_id,'',e);row.append(b);}
  else row.append(el('span','Existing exception','muted'));box.append(row);
 }
}
let lastSkipMode=null;
function renderSkips(){
 const box=$('vip-skips');box.replaceChildren();
 const never=mode()==='never',leadership=mode()==='r4',ctx=lastTrainContext(),options=extra(),details=box.closest('details');
 if(never&&lastSkipMode!==mode())details.open=true;lastSkipMode=mode();
 details.querySelector('summary').textContent=never?'Never Had / Longest Wait · review candidates':leadership?'Weekly VIP deferrals · longest R4 VIP wait first':'Weekly VIP deferrals (up to 35 suggestions)';
 box.classList.toggle('checks',!never);
 box.classList.toggle('dt-candidate-list',never);
 box.style.gridTemplateColumns='';box.style.maxHeight='';
 if(never)box.append(el('p','Sorted by longest wait across both roles. Review the last conductor and VIP dates separately. No linked record may indicate an unverified older nickname.','muted dt-candidate-hint'));
 const eligible=(id,role)=>!t.eligibility({id,role,date:date(),mode:mode(),members,history,...options}).length;
 const ranked=leadership?t.rotationOrder({date:date(),history,role:'vip',order:rotation(),activeIds:leaderIds()}):t.longestWait({members,history,date:date(),vsRecordCounts:options.vsRecordCounts});
 const ids=ranked.filter(id=>{if(!never)return eligible(id,'vip')||skipIds().includes(id);const m=members.find(m=>m.id===id);return m&&!m.archived_at&&!m.departed&&!leaderIds().has(id)&&(eligible(id,'vip')||eligible(id,'conductor')||skipIds().includes(id)||excludedFor(id));}).slice(0,35);
 for(const id of ids){
  const label=el('label'),input=el('input');input.type='checkbox';input.checked=skipIds().includes(id);input.setAttribute('aria-label','Defer VIP for '+name(id));input.onchange=()=>{toggleSkip(id,input.checked);if(mode()==='roulette')updatePool();else render();};
  if(never){
   const row=el('article','','dt-candidate');
   const last=ctx.latest.get(id)||{};
   const title=el('strong',name(id),'dt-candidate-name');
   const dates=el('div','','dt-candidate-dates');
   for(const [key,caption] of [['conductor','Last conductor'],['vip','Last VIP']]){
    const cell=el('div','','dt-candidate-date');
    cell.append(el('span',caption,'muted'),el('strong',dateWait(last[key],ctx.asOf)));
    dates.append(cell);
   }
   const controls=el('div','','dt-candidate-controls');
   label.className='dt-candidate-defer';label.append(input,el('span','Defer VIP'));
   const excluded=excludedFor(id),btn=el('button',excluded?'Excluded':'Exclude week','dt-candidate-action');btn.type='button';btn.disabled=!!excluded||!canExclude();
   btn.onclick=()=>{const why=prompt('Optional reason for excluding '+name(id)+' from both train roles this server week:','');if(why!==null)void changeExclusion(id,why);};
   controls.append(label,btn);row.append(title,dates,controls);box.append(row);
  }else{label.append(input,document.createTextNode(name(id)));box.append(label);}
 }
 if(never&&!ids.length)box.append(el('p','No eligible candidates found.','muted'));
}
function seat(){const [n,role]=$('drawseat').value.split('/');return {n:Number(n),role}}
function poolInput(){const {n,role}=seat();return {kind:$('poolkind').value,selectedIds:[...$('checks').querySelectorAll('input:checked')].map(x=>x.value),typedNames:$('names').value.split(/[,\n]+/),role,date:date(),members,history,resolve,reserved:reserved(n,role),excluded:unavailable.get(seatKey(n,role))||[],...extra()};}
function pool(){const input=poolInput();if(connected&&Array.isArray(context?.rouletteIds)){const allow=new Set(context.rouletteIds);input.excluded=[...(input.excluded||[]),...members.filter(m=>!allow.has(m.id)).map(m=>m.id)];}const result=t.roulettePool(input);if(connected&&Array.isArray(context?.rouletteIds)){const allow=new Set(context.rouletteIds);for(const row of result.rejected)if(!allow.has(row.id))row.reasons.push('Previous week VS minimums not verified');}return result}
function paint(ids,c=$('wheel')){if(!c)return;const ctx=c.getContext('2d');ctx.clearRect(0,0,640,640);ctx.fillStyle='#123020';ctx.beginPath();ctx.arc(320,320,312,0,Math.PI*2);ctx.fill();if(!ids.length){ctx.fillStyle='#efcb7d';ctx.font='24px system-ui';ctx.textAlign='center';ctx.fillText('No eligible entrants',320,326);return;}const colors=['#305b42','#d1ae64','#46715a','#765e35','#224735','#b48c48'];ids.forEach((id,i)=>{const a=-Math.PI/2+i*Math.PI*2/ids.length,b=-Math.PI/2+(i+1)*Math.PI*2/ids.length;ctx.beginPath();ctx.moveTo(320,320);ctx.arc(320,320,308,a,b);ctx.closePath();ctx.fillStyle=colors[i%colors.length];ctx.fill();ctx.strokeStyle='#0c221b';ctx.lineWidth=2;ctx.stroke();ctx.save();ctx.translate(320,320);ctx.rotate((a+b)/2);ctx.textAlign='right';ctx.fillStyle=i%2===0?'#fff7e3':'#132218';ctx.font='bold '+(ids.length>16?16:22)+'px system-ui';ctx.fillText(name(id).slice(0,20),287,7);ctx.restore();});ctx.beginPath();ctx.arc(320,320,31,0,Math.PI*2);ctx.fillStyle='#e9c77b';ctx.fill();}
function updatePool(){if(busy)return;const p=pool(),{n,role}=seat();$('custom').hidden=$('poolkind').value==='all';$('poolinfo').textContent=p.eligible.length+' eligible · '+p.rejected.length+' excluded'+(p.unknown.length?' · '+p.unknown.length+' unresolved names':'');const box=$('poolerrors');box.replaceChildren();for(const r of p.rejected)box.append(el('div',name(r.id)+': '+r.reasons.join('; ')));for(const v of p.unknown)box.append(el('div','Unresolved: '+v));if($('wheel')){$('wheel').style.transition='none';$('wheel').style.transform='rotate(0deg)';paint(p.eligible);}$('spin').disabled=loading||!p.eligible.length||!!selected(n,role)||!!savedFor(n);$('redraw').disabled=loading||!selected(n,role)||!!savedFor(n);}
async function spin(redraw=false){
 if(busy||loading||connected&&!context)return;const {n,role}=seat(),previous=redraw?selected(n,role):null;
 let reason='';if(redraw){if(!previous)return;reason=prompt('Why is '+name(previous)+' unavailable?')?.trim()||'';if(!reason)return;unavailable.set(seatKey(n,role),[...(unavailable.get(seatKey(n,role))||[]),previous]);}
 const p=pool();if(!p.eligible.length){if(redraw)set(n,role,null);status('No eligible entrants. Leave this seat pending.');render();return;}
 busy=true;render();for(const id of ['poolkind','drawseat','names','spin','redraw'])$(id).disabled=true;
 try{
  let winner,ids;if(live()){const input=poolInput();const result=await post({action:'double_train_draw',date:date(),train_no:n,role,kind:input.kind,selectedIds:input.selectedIds,typedNames:input.typedNames,reserved:input.reserved,excluded:input.excluded,vipSkips:input.vipSkips,previousWinner:previous,reason});winner=result.winner;ids=result.pool;}else{winner=t.drawWinner({eligible:p.eligible});ids=p.eligible;}
  if(!winner||!ids.includes(winner))throw Error('No valid draw result');paint(ids);set(n,role,winner);$('winner').textContent='Winner: '+name(winner);$('drawlog').prepend(el('div','Train '+n+' '+role+': '+name(winner)+' · '+ids.length+' entrants'+(redraw?' · redraw: '+reason:'')));const i=t.ROULETTE_SEQUENCE.findIndex(x=>x.train_no===n&&x.role===role),next=t.ROULETTE_SEQUENCE[i+1];if(next)$('drawseat').value=next.train_no+'/'+next.role;
 }catch(e){status(e.message)}finally{busy=false;for(const id of ['poolkind','drawseat','names'])$(id).disabled=false;render();}
}
$('date').onchange=async()=>{if(!t.isValidDate(date())||date()<t.EFFECTIVE_DATE){$('date').value=t.EFFECTIVE_DATE;}setupModes();status('');await loadContext();render();};
$('mode').onchange=async()=>{chosenModes.set(date(),mode());for(const n of [1,2])if(!savedFor(n)&&!editing.has(trainKey(n))){set(n,'conductor',null);set(n,'vip',null);}status('');if(connected&&t.scheduleFor(date())==='vs')await loadContext();render();};$('save-roll').onclick=()=>resolveSaveTies(false);$('save-manual').onclick=()=>resolveSaveTies(true);$('recommend').onclick=()=>suggest();$('alternative').oninput=()=>{if(mode()==='manual')render();};$('publicdate').onchange=renderPublic;$('poolkind').onchange=updatePool;$('drawseat').onchange=updatePool;$('names').oninput=updatePool;$('checks').onchange=updatePool;$('spin').onclick=()=>spin();$('redraw').onclick=()=>spin(true);
$('rotation').onclick=()=>{const box=$('rotation-list');box.replaceChildren();const ledger=[...history];for(let i=0;i<28;i++){const d=t.shift(date(),i);if(t.scheduleFor(d)!=='r4')continue;const a=t.recommendDay({date:d,mode:'r4',members,history:ledger,existing:ledger.filter(x=>x.train_date===d&&x.train_no),...extra()});for(const s of a.slots){box.append(el('p',d+' · '+displayTime(s.train_no)+': '+name(s.member_id)+' / '+name(s.vip_member_id)));if(!s.saved&&s.member_id&&s.vip_member_id)ledger.push({...s,train_date:d,source:'r4'});}}};
const today=t.serverToday(),requested=query.get('date');$('date').value=requested&&t.isValidDate(requested)&&requested>=t.EFFECTIVE_DATE?requested:today<t.EFFECTIVE_DATE?t.EFFECTIVE_DATE:today;$('publicdate').value=today;setupModes();
if(connected){members=[];history=[];rank=[];render();if(!embedded)await loadContext();}else{$('data-status').textContent='Sample data sandbox. Nothing saved here reaches the live Hub.';buildChecks();render();}
if(embedded){let activated=false;const activate=()=>{if(!activated){activated=true;void loadContext();}};document.addEventListener('utw-double-train-activate',activate);document.addEventListener('utw-double-train-plan',async event=>{const d=event.detail?.date,n=Number(event.detail?.trainNo);if(!t.isValidDate(d)||d<t.EFFECTIVE_DATE||busy)return;activated=true;$('date').value=d;setupModes();status('');await loadContext();if([1,2].includes(n)&&savedFor(n))edit(n);render();desk.scrollIntoView({block:'start',behavior:'smooth'});});document.addEventListener('utw-double-train-refresh',()=>{if(activated&&!busy&&!loading)void loadContext();});if(!document.getElementById('tab-trains')?.hidden)activate();}

