const t=(()=>{
// Draft UTW double-train rule engine. Offline only; no network or persistence.
const EFFECTIVE_DATE='2026-12-07';
const R4_ROSTER=Object.freeze([
 {label:'Baba',memberId:'9e913464-558a-44b9-ba0b-35dfba2f9c6a'},
 {label:'Catalyst',memberId:'115bf671-a7fc-4c30-a5cd-4042af956b7e'},
 {label:'Savvy',memberId:'c447db67-02f0-48f3-a0bf-e3ba37fddfe2'},
 {label:'Tiny',memberId:'038f0c32-5428-450c-8a39-7f98b7b3652d'},
 {label:'Movich',memberId:'ea01ce15-b96d-41dd-a4d2-3d7e6b3518c0'},
 {label:'Noosh',memberId:'e4367cfd-9200-4132-8a67-f70066bac06b'},
 {label:'Devi',memberId:'f98a2b36-49d4-4a5e-b3d0-83ceb5f282ba'},
 {label:'Crum',memberId:'2a451fb1-d082-453e-aaea-fe7081a772ea'},
 {label:'Chibi Tsarina Aura',memberId:'ac0e6c60-a8e7-44c7-9891-55bec518448d'},
 {label:'SeaBeast',memberId:'ebab9318-c776-4874-9a6c-a89fa5b35670'},
 {label:'BambiTheFirst',memberId:'4336d601-8e69-474c-8c04-89ad5e7c063c'}
]);
const SCHEDULE=Object.freeze(['vs','ds','donations','never','r4','roulette','r4']);
const LABELS=Object.freeze({ds:'Desert Storm MVP',donations:'Top Donations',never:'Never Had a Train / R4 Vote',r4:'R4/5 Rotation',roulette:'Roulette',vs:'VS Rankings',save:'VS Save Contest',manual:'R4-approved alternative'});
const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const day=date=>new Date(date+'T00:00:00Z').getUTCDay();
const weekStart=date=>shift(date,-((day(date)+6)%7));
// Use the existing 35-day calendar anchored at Stage 13, August 3, 2026.
const calendarStart=date=>shift('2026-08-03',Math.floor((Date.parse(date+'T00:00:00Z')-Date.parse('2026-08-03T00:00:00Z'))/(35*86400000))*35);
const calendarEnd=date=>shift(calendarStart(date),34);
const serverToday=(now=new Date())=>new Date(now.getTime()-2*3600000).toISOString().slice(0,10);
const isValidDate=date=>typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
function scheduleFor(date){if(!isValidDate(date))throw Error('Invalid server date');return date<EFFECTIVE_DATE?null:SCHEDULE[day(date)];}
function sourceWeek(date,mode){return mode==='vs'?weekStart(date):mode==='donations'?shift(weekStart(date),-7):null;}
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
// Keep new-system round counts intact; use oldest actual leadership seat as the
// priority within each conductor round. VIP has randomized priority. Exclude vote/participation
// rewards and future reservations from historical rotation priority.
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
 // Stable pseudorandom VIP order per server date. Prefer fewer new-system VIP
 // turns for fairness, but do not use historical conductor or VIP wait dates.
 // The same date gives the same suggestion on refresh and in rotation previews.
 if(role==='vip'){
  const priority=id=>{
   let h=2166136261;
   for(const c of 'leadership-vip:'+date+':'+id)h=Math.imul(h^c.charCodeAt(0),16777619);
   h=Math.imul(h^(h>>>16),0x85ebca6b);
   h=Math.imul(h^(h>>>13),0xc2b2ae35);
   return (h^(h>>>16))>>>0;
  };
  return candidates.sort((a,b)=>(counts.get(a)||0)-(counts.get(b)||0)||priority(a)-priority(b)||String(a).localeCompare(String(b)));
 }
 return candidates.sort((a,b)=>(counts.get(a)||0)-(counts.get(b)||0)||(last.get(a)||'').localeCompare(last.get(b)||'')||order.indexOf(a)-order.indexOf(b));
}
// Both primary suggestions and backups use the same ranking and rotation gates.
function rankedSeatIds({mode,slot,role,slots,date,history,members,exceptions=[],ranking=[],teamA=[],teamB=[],rotation=R4_ROSTER.map(x=>x.memberId),rosterIds=[],vsRecordCounts={},vipSkips=[],manualRanking=null}){
 const key=role==='conductor'?'member_id':'vip_member_id';
 const activeIds=new Set(members.filter(m=>activeMember(m,date,exceptions)).map(idKey));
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
  const active=members.filter(m=>activeMember(m,date,exceptions)&&r4Ids.has(m.id)).map(idKey);const count=new Map(active.map(id=>[id,0]));
  const planned=[...other,assignment].filter(a=>a.source==='r4'&&dateOf(a)>=EFFECTIVE_DATE).sort((a,b)=>dateOf(a).localeCompare(dateOf(b))||(slotOf(a)??1)-(slotOf(b)??1));
  for(const a of planned){const id=conductorOf(a);if(!count.has(id))continue;const min=Math.min(...count.values());if(count.get(id)>min){errors.push('Leadership conductor rotation conflict on '+dateOf(a)+': every active leader must conduct before anyone repeats');break;}count.set(id,count.get(id)+1);}
 }
 return [...new Set(errors)];
}

return {EFFECTIVE_DATE,R4_ROSTER,SCHEDULE,LABELS,shift,day,weekStart,calendarStart,calendarEnd,serverToday,isValidDate,scheduleFor,sourceWeek,makeNameResolver,mergeHistory,categoryOf,eligibility,rankRows,longestWait,rotationOrder,recommendDay,backupCandidates,roulettePool,ROULETTE_SEQUENCE,uniformIndex,drawWinner,recordDraw,publicTrainRows,calendarSlots,validateAssignment};})();

export default t;
