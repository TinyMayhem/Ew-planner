// R4 review signals, not automatic removal decisions.
export const WEIGHTS={weekly:25,daily:15,war:30,poll:15,donation:10,ds:5};
export const DEFAULT_DONATION_TARGET=25000;
const ratio=(a,b)=>b?a/b:0;
const validScore=x=>x!==null&&x!==''&&Number.isFinite(Number(x))&&Number(x)>=0;
const dateAdd=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const watchWindow=today=>({from:dateAdd(today,-28),to:dateAdd(today,-1)});
function unique(rows,key){
 const map=new Map();
 for(const row of rows){if(!map.has(key(row)))map.set(key(row),row)}
 return [...map.values()];
}
function metric(rows,target,weight,minSamples,minMiss,minRate){
 const known=rows.filter(r=>validScore(r.points));
 const misses=known.filter(r=>Number(r.points)<target);
 const flag=known.length>=minSamples&&misses.length>=minMiss&&ratio(misses.length,known.length)>=minRate;
 return {recorded:known.length,misses:misses.length,zeros:known.filter(r=>Number(r.points)===0).length,
  average:known.length?Math.round(known.reduce((s,r)=>s+Number(r.points),0)/known.length):null,
  flag,points:flag?Math.max(1,Math.round(weight*ratio(misses.length,known.length))):0,target,entries:known};
}
export function buildWatchlist({members=[],daily=[],weekly=[],donations=[],polls=[],votes=[],ds=[],attendance=[],from,to,donationTarget=DEFAULT_DONATION_TARGET,attendanceAvailable=false,reviewStarts={}}){
 const output=[];
 const dates=(r)=>r.date>=from&&r.date<=to;
 const byId=(rows,id)=>rows.filter(r=>String(r.memberId)===id);
 const pollVotes=new Map(votes.map(v=>[v.poll_id+'|'+v.member_id,v.response]));
 for(const m of members.filter(m=>!m.archived_at)){
  const id=String(m.id),start=reviewStarts[id]||from;
  const eligible=r=>dates(r)&&r.date>=start;
  const weekEligible=r=>eligible(r)&&dateAdd(r.date,6)<=to;
  const d=metric(unique(byId(daily,id).filter(eligible),r=>r.date),7200000,15,5,2,.25);
  const w=metric(unique(byId(weekly,id).filter(weekEligible),r=>r.date),42000000,25,2,2,.5);
  const g=metric(unique(byId(donations,id).filter(weekEligible),r=>r.date),donationTarget,10,2,2,.5);
  const pe=polls.filter(p=>p.status==='finalized'&&p.event_date>=from&&p.event_date>=start&&p.event_date<=to&&Array.isArray(p.roster)&&p.roster.some(x=>String(x.id)===id))
   .map(p=>({date:p.event_date,event:p.title||p.event_type,response:pollVotes.get(p.id+'|'+id)||'missing'}));
  const missing=pe.filter(p=>p.response==='missing').length;
  const pf=pe.length>=2&&missing>=2&&ratio(missing,pe.length)>=1/3;
  const p={recorded:pe.length,misses:missing,no:pe.filter(x=>x.response==='no').length,flag:pf,points:pf?Math.round(15*ratio(missing,pe.length)):0,entries:pe};
  const manual=byId(attendance,id).filter(eligible);
  const warEntries=manual.filter(r=>r.kind==='war'&&r.status!=='unknown');
  const warMiss=warEntries.filter(r=>['missed','no_show'].includes(r.status));
  const warEligible=warEntries.filter(r=>r.status!=='excused');
  const noShows=warMiss.filter(r=>r.status==='no_show').length;
  const wf=warMiss.length>=2||noShows>=1;
  const war={recorded:warEligible.length,misses:warMiss.length,noShows,excused:warEntries.length-warEligible.length,flag:wf,
   points:wf?Math.min(30,Math.max(noShows?15:0,Math.round(30*ratio(warMiss.length,warEligible.length)))):0,entries:warEntries,available:attendanceAvailable};
  const played=unique(byId(ds,id).filter(eligible).filter(r=>validScore(r.points)&&Number(r.points)>0),r=>r.date+'|'+r.team);
  const dsManual=manual.filter(r=>r.kind==='ds'&&r.status!=='unknown');
  const dsMiss=dsManual.filter(r=>r.status==='no_show'&&!played.some(x=>x.date===r.date&&x.team===r.event));
  const dsFlag=dsMiss.length>=1;
  const storm={recorded:played.length,misses:dsMiss.length,flag:dsFlag,points:dsFlag?5:0,entries:played,manual:dsManual,available:attendanceAvailable};
  const categories={weekly:w,daily:d,war,poll:p,donation:g,ds:storm};
  const flags=Object.keys(categories).filter(k=>categories[k].flag);
  const domains=new Set(flags.map(k=>['weekly','daily'].includes(k)?'vs':k));
  const risk=Object.values(categories).reduce((s,x)=>s+x.points,0);
  const level=domains.size>=3||domains.size>=2&&risk>=50?'priority':domains.size>=2?'review':flags.length?'monitor':'none';
  output.push({id,name:m.display_name,categories,flags,domains:domains.size,risk,level,reviewStart:reviewStarts[id]||null});
 }
 const order={priority:0,review:1,monitor:2,none:3};
 return output.sort((a,b)=>order[a.level]-order[b.level]||b.risk-a.risk||b.domains-a.domains||a.name.localeCompare(b.name));
}
