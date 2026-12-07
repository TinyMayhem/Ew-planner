// Day 2, 3, 4 score contest. Missing values are never interpreted as zero.
// The daily target is a goal; the actual ranking uses absolute three-day distance.
export const SAVE_TARGET=21600000;
export const SAVE_DAYS=[2,3,4];
export function saveContestStandings(rows=[]){
 const byMember=new Map(),uploaded=new Set();
 for(const r of rows){
  const day=Number(r.day_number),points=Number(r.points),id=r.member_id;
  if(!SAVE_DAYS.includes(day)||!id||r.points===null||r.points===''||!Number.isSafeInteger(points)||points<0)continue;
  uploaded.add(day);
  if(!byMember.has(id))byMember.set(id,new Map());
  const scores=byMember.get(id);scores.set(day,Math.max(points,scores.get(day)??0));
 }
 const standings=[],incomplete=[];
 for(const [member_id,scores] of byMember){
  const missing=SAVE_DAYS.filter(d=>!scores.has(d));
  if(missing.length){incomplete.push({member_id,missing});continue;}
  const day2=scores.get(2),day3=scores.get(3),day4=scores.get(4),total=day2+day3+day4;
  if(!Number.isSafeInteger(total))continue;
  standings.push({member_id,day2,day3,day4,total,distance:Math.abs(total-SAVE_TARGET)});
 }
 standings.sort((a,b)=>a.distance-b.distance||String(a.member_id).localeCompare(String(b.member_id)));
 return {standings,incomplete,missingDays:SAVE_DAYS.filter(d=>!uploaded.has(d))};
}
export function rouletteSaveTies(standings,randomIndex){
 const out=[];
 for(let i=0;i<standings.length;){
  let end=i+1;while(end<standings.length&&standings[end].distance===standings[i].distance)end++;
  const group=standings.slice(i,end);
  for(let j=group.length-1;j>0;j--){const k=randomIndex(j+1);[group[j],group[k]]=[group[k],group[j]];}
  out.push(...group);i=end;
 }
 return out;
}

export function validateSaveTieOrder(standings,order){
 if(!Array.isArray(order)||order.length!==standings.length||new Set(order).size!==standings.length)return false;
 const ids=new Map(standings.map(r=>[r.member_id,r.distance]));
 return order.every((id,i)=>ids.has(id)&&(i===0||ids.get(order[i-1])<=ids.get(id)));
}
export function saveTieGroups(standings){
 const groups=[];
 for(const row of standings){const last=groups.at(-1);if(last?.[0]?.distance===row.distance)last.push(row);else groups.push([row]);}
 return groups.filter(g=>g.length>1);
}
