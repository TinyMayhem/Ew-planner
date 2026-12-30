// The Hub directory is the canonical identity list. VS backup rows provide
// reference names and legacy IDs, not a second independent active roster.
export const rosterKey=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function rosterLinks(directory,aliases,source,sourceAliases){
 const owners=new Map();
 function add(label,id){const k=rosterKey(label);if(!k)return;const ids=owners.get(k)||new Set();ids.add(String(id));owners.set(k,ids)}
 for(const m of directory)add(m.display_name,m.id);
 for(const a of aliases)add(a.alias,a.member_id);
 const bySource=new Map();
 for(const a of sourceAliases){const id=String(a.source_member_id);const names=bySource.get(id)||[];names.push(a.alias);bySource.set(id,names)}
 return source.map(s=>{
  const id=String(s.source_member_id??s.id),name=s.name??s.member_name;
  const ids=new Set([name,...(bySource.get(id)||[])].flatMap(n=>[...(owners.get(rosterKey(n))||[])]));
  return {id,name,memberId:ids.size===1?[...ids][0]:null,ambiguous:ids.size>1,source:s};
 });
}
export function sharedThpRoster(directory,aliases,source,sourceAliases,history=[]){
 const links=rosterLinks(directory,aliases,source,sourceAliases);
 const usedHistory=new Set(history.map(r=>String(r.source_member_id)));
 return directory.filter(m=>!m.archived_at).map(m=>{
  const id=String(m.id),linked=links.filter(l=>l.memberId===id);
  // Retain old external IDs for existing THP history; new recruits can use
  // their permanent Hub ID before they exist in VS.
  const withHistory=linked.filter(l=>usedHistory.has(l.id));
  const chosen=usedHistory.has(id)?id:withHistory.length===1?withHistory[0].id:linked.length===1?linked[0].id:id;
  return {id:chosen,source_member_id:chosen,member_id:id,name:m.display_name,
   aliases:[...new Set([...aliases.filter(a=>String(a.member_id)===id).map(a=>a.alias),...linked.map(l=>l.name)])]};
 });
}
export function vsRosterReview(directory,aliases,source,sourceAliases){
 const timestamp=source.reduce((max,m)=>String(m.synced_at||'')>max?String(m.synced_at):max,'');
 const active=source.filter(s=>s.synced_at===timestamp&&s.source_payload?.is_active===true);
 const byId=new Map(directory.map(m=>[String(m.id),m]));
 const linked=rosterLinks(directory,aliases,active,sourceAliases);
 const confirmed=new Set(linked.map(l=>l.memberId).filter(Boolean));
 const missing=active.length>=80?directory.filter(m=>!m.archived_at&&!confirmed.has(String(m.id))).map(m=>({id:m.id,name:m.display_name})):[];
 return {timestamp,activeCount:active.length,missing,issues:linked
  .filter(l=>!l.memberId||byId.get(l.memberId)?.archived_at)
  .map(l=>({name:l.name,memberId:l.memberId,ambiguous:l.ambiguous,archived:!!byId.get(l.memberId)?.archived_at}))};
}
