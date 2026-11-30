export const categories=['Everyday essentials','VS & alliance','Season tasks','Events','Daily essentials','Combat & progression','Bosses & first blood','Plundering','Profession skills','Limited-time events'];
export const seasonValid=s=>typeof s==='string'&&/^(post-)?s([1-9]|[1-9][0-9])$/.test(s);
export function seasonLabel(s){return 'Season '+s.replace(/^post-s|^s/,'')+(s.startsWith('post-')?' Post Season':'')}
export function serverDay(now=Date.now()){return new Date(now-7200000).toISOString().slice(0,10)}
export function nextReset(now=Date.now()){return (Math.floor((now-7200000)/86400000)+1)*86400000+7200000}
export function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s}
export function todaysTasks(tasks,day,profession='engineer'){const weekday=new Date(day+'T00:00:00Z').getUTCDay();return tasks.filter(t=>t.active&&(!t.days.length||t.days.includes(weekday))&&(!t.start||day>=t.start)&&(!t.end||day<=t.end)&&(!t.profession||t.profession===profession))}
export function readProfession(storage){try{return storage.getItem('utw-checklist:profession')==='war-leader'?'war-leader':'engineer'}catch{return 'engineer'}}
export function writeProfession(storage,profession){try{storage.setItem('utw-checklist:profession',profession);return true}catch{return false}}
export function readProgress(storage,season,day){try{const p=JSON.parse(storage.getItem('utw-checklist:'+season)||'null');return p?.day===day&&Array.isArray(p.done)?p.done.filter(x=>typeof x==='string'):[]}catch{return []}}
export function writeProgress(storage,season,day,done){try{storage.setItem('utw-checklist:'+season,JSON.stringify({day,done}));return true}catch{return false}}
export function validateTasks(tasks){
 if(!Array.isArray(tasks)||tasks.length>100)throw Error('Use up to 100 tasks.');
 const ids=new Set();
 return tasks.map(t=>{
  if(!t||typeof t.id!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(t.id)||ids.has(t.id)||typeof t.name!=='string'||!t.name.trim()||t.name.length>140||!Number.isInteger(t.cat)||t.cat<0||t.cat>=categories.length||typeof t.active!=='boolean'||!Array.isArray(t.days)||t.days.length>7||t.days.some(d=>!Number.isInteger(d)||d<0||d>6)||typeof t.note!=='string'||t.note.length>500)throw Error('Check task names, categories, days and notes.');
  const start=t.start??'',end=t.end??'',profession=t.profession??'';
  if((start!==''&&!validDate(start))||(end!==''&&!validDate(end))||(start&&end&&start>end)||!['','engineer','war-leader'].includes(profession))throw Error('Check task dates and profession.');
  ids.add(t.id);return {id:t.id,name:t.name.trim(),cat:t.cat,active:t.active,days:[...new Set(t.days)],note:t.note.trim(),start,end,profession};
 });
}
