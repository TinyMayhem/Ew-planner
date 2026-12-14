// Shared poll profession and exact roster matching helpers.
export const nameKey=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function nameIndex(members,aliases=[]){
 const index=new Map(),ids=new Set(members.map(m=>m.id));
 const add=(name,id)=>{const key=nameKey(name);if(!key||!ids.has(id))return;if(!index.has(key))index.set(key,new Set());index.get(key).add(id)};
 for(const m of members)add(m.display_name??m.name,m.id);
 for(const a of aliases){add(a.alias,a.member_id);add(a.alias_key,a.member_id)}
 return index;
}
export function professionMap(members,aliases,source,sourceAliases){
 const index=nameIndex(members,aliases),out=new Map();
 for(const row of source){
  if(row.source_payload?.is_active===false)continue;
  const names=[row.name,...sourceAliases.filter(a=>a.source_member_id===row.source_member_id).map(a=>a.alias)];
  const ids=new Set(names.flatMap(n=>[...(index.get(nameKey(n))||[])]));
  if(ids.size!==1)continue;
  const id=[...ids][0],p=row.source_payload?.profession;
  if(!['engineer','war_leader'].includes(p))continue;
  if(out.has(id)&&out.get(id)!==p)out.set(id,'unknown');else out.set(id,p);
 }
 return out;
}
export function professionTotals(roster,votes,members){
 const result=Object.fromEntries(['engineer','war_leader','unknown','total'].map(k=>[k,{yes:0,no:0,maybe:0,missing:0,total:0}]));
 const by=new Map(votes.map(v=>[v.member_id,v.response])),prof=new Map(members.map(m=>[m.id,m.profession]));
 for(const id of new Set(roster.map(m=>m.id))){
  const p=prof.get(id),group=['engineer','war_leader'].includes(p)?p:'unknown',response=by.get(id),r=['yes','no','maybe'].includes(response)?response:'missing';
  for(const k of [group,'total']){result[k][r]++;result[k].total++}
 }
 return result;
}
export function attendanceNames(text){
 return [...new Set(String(text??'').split(/[\n\r,;\t]+/).map(raw=>raw.trim()).filter(Boolean))];
}
// Manual matches are scoped to the current pasted names and never become aliases.
export function reviewAttendance(text,members,aliases,confirmed=new Map()){
 const active=members.filter(m=>!m.archived_at),activeIds=new Set(active.map(m=>m.id));
 const index=nameIndex(active,aliases),seen=new Set(),matched=[],unmatched=[];
 for(const name of attendanceNames(text)){
  const ids=index.get(nameKey(name)),manual=confirmed.get(name);
  const id=activeIds.has(manual)?manual:ids?.size===1?[...ids][0]:null;
  if(!id){unmatched.push(name);continue}
  if(seen.has(id))continue;seen.add(id);matched.push(id);
 }
 return {matched,unmatched};
}

// Count only saved, explicitly attended evidence. Attendees outside the poll
// roster still count, but are reported separately from eligible nonresponders.
export function actualAttendanceSummary(roster,votes,members,attendance){
 const eligible=new Set(roster.map(m=>m.id)),by=new Map(votes.filter(v=>eligible.has(v.member_id)).map(v=>[v.member_id,v.response]));
 const prof=new Map(members.map(m=>[m.id,m.profession]));
 const attended=[...new Set(attendance.filter(r=>r.status==='attended').map(r=>r.member_id))];
 const groups=Object.fromEntries(['yes','no','maybe','missing','outside'].map(k=>[k,[]]));
 const totals=Object.fromEntries(['engineer','war_leader','unknown','total'].map(k=>[k,{yes:0,no:0,maybe:0,missing:0,outside:0,total:0}]));
 for(const id of attended){
  const response=by.get(id),bucket=!eligible.has(id)?'outside':['yes','no','maybe'].includes(response)?response:'missing';
  const p=prof.get(id),group=['engineer','war_leader'].includes(p)?p:'unknown';
  groups[bucket].push(id);
  for(const key of [group,'total']){totals[key][bucket]++;totals[key].total++}
 }
 const present=new Set(attended),yesVoters=[...by].filter(([,response])=>response==='yes').map(([id])=>id);
 return {totals,groups,yesVoters:yesVoters.length,yesNotConfirmed:yesVoters.filter(id=>!present.has(id)),evidenceCount:new Set(attendance.map(r=>r.member_id)).size};
}
