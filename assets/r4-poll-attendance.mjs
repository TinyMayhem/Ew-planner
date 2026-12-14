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
