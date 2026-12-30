import train from './double-train-rules.mjs';
import {rouletteSaveTies} from './vs-save-contest.mjs';
export function qualifiedRoulette(weekly, daily){
 const scores=new Map();
 for(const row of daily){const d=Number(row.day_number),p=Number(row.points);if(d<1||d>6||row.points==null||!Number.isFinite(p))continue;const k=row.member_id+'/'+d;scores.set(k,Math.max(p,scores.get(k)??0))}
 return [...new Set(weekly.filter(r=>Number(r.points)>=42000000&&[1,2,3,4,5,6].every(d=>scores.get(r.member_id+'/'+d)>=7200000)).map(r=>r.member_id))];
}
// Ranked awards go first so a random/longest-wait selection cannot steal a VS,
// donations or DS winner's weekly cooldown. Both leadership days stay chronological.
export function planTrainWeek({week,members,history,exceptions,r4Ids,ranking,donations,teamA,teamB,saveContest,saveWeek,rouletteIds,randomIndex,vipSkips=[]}){
 if(!train.isValidDate(week)||train.weekStart(week)!==week)throw Error('Train week must begin on Sunday');
 const ledger=[...history],added=[],issues=[],pending=[];
 const end=train.shift(week,6),rotation=[...r4Ids],all={members,exceptions,r4Ids};
 const eligible=(date,mode,id,role,reserved)=>!train.eligibility({...all,id,role,date,mode,history:ledger,reserved}).length;
 const dates=Array.from({length:7},(_,i)=>train.shift(week,i));
 for(const date of dates){
  const existing=ledger.filter(a=>a.train_date===date&&a.train_no);
  for(const a of existing){const mode=train.categoryOf(a)==='vs'&&/Save Contest/i.test(a.slot||'')?'save':train.scheduleFor(date);for(const [role,id] of [['conductor',a.member_id],['vip',a.vip_member_id]])if(!id||train.eligibility({...all,id,role,date,mode,history:ledger.filter(x=>x!==a)}).length)issues.push(date+' Train '+a.train_no+': existing '+role+' needs review');}
 }
 const order=[0,1,2,4,6,3,5]; // VS, DS, donations, R4, R4, wait, roulette
 for(const i of order){
  const date=dates[i],kind=train.scheduleFor(date),mode=kind==='vs'&&saveWeek?'save':kind;
  const existing=ledger.filter(a=>a.train_date===date&&a.train_no);
  if(existing.length===2)continue;
  let slots;
  if(mode==='roulette'){
   const seen=existing.flatMap(a=>[a.member_id,a.vip_member_id]).filter(Boolean);
   slots=[1,2].map(n=>({train_no:n,saved:existing.some(a=>a.train_no===n)}));
   for(const s of slots)if(!s.saved)for(const [key,role] of [['member_id','conductor'],['vip_member_id','vip']]){
    const pool=rouletteIds.filter(id=>eligible(date,mode,id,role,seen)&&!(role==='vip'&&vipSkips.includes(id)));
    if(pool.length){s[key]=pool[randomIndex(pool.length)];seen.push(s[key]);}
   }
  }else{
   const manualRanking=mode==='save'&&saveContest&&!saveContest.missingDays.length?
    (saveContest.tieOrder||rouletteSaveTies(saveContest.standings,randomIndex).map(r=>r.member_id)):null;
   slots=train.recommendDay({...all,date,mode,history:ledger,existing,rotation,ranking:mode==='donations'?donations:ranking,teamA,teamB,manualRanking,vipSkips}).slots;
  }
  for(const s of slots)if(!s.saved){
   if(!s.member_id||!s.vip_member_id){pending.push({date,train_no:s.train_no,mode,reason:mode==='roulette'?'Not enough verified previous-week VS qualifiers':mode==='save'?'Missing contest data or eligible entrants':'Missing scores or eligible candidates'});continue;}
   const row={id:'planned:'+date+'/'+s.train_no,train_date:date,train_no:s.train_no,source:mode,member_id:s.member_id,vip_member_id:s.vip_member_id};
   const errors=train.validateAssignment({assignment:row,mode,...all,history:ledger});
   if(errors.length){pending.push({date,train_no:s.train_no,mode,reason:errors.join('; ')});continue;}
   ledger.push(row);added.push(row);
  }
 }
 return {added,issues,pending,week,end};
}
