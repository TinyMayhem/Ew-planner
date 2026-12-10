const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const x=document.createElement(tag);if(value!==null&&value!==undefined)x.textContent=String(value);if(cls)x.className=cls;return x};
const fmt=x=>Number(x).toLocaleString('en-CA');
const names={weekly:'Weekly VS',daily:'Daily VS',war:'War attendance',poll:'Polls',donation:'Donations',ds:'Desert Storm'};
const levels={priority:'Priority review',review:'Review',monitor:'Single concern',none:'No repeated flags'};
let data=null,busy=false;
function metric(m,key){
 const c=m.categories[key],td=el('td');
 if(key==='ds'){td.append(el('strong',c.recorded?c.recorded+' played':'No positive record'),el('small',c.recorded?'+'+m.dsCredit+' credit':'No penalty','stat-muted'));return td}
 if(!c.recorded){td.append(el('span','Unknown','report-unknown'));if(key==='war'&&c.excused)td.append(el('small',c.excused+' excused','stat-muted'));return td}
 const line=c.misses+'/'+c.recorded+(key==='poll'?' unanswered':key==='war'?' missed':' below');
 td.append(el('strong',line,c.flag?'report-low':''),el('small',c.flag?'+'+c.points+' risk':key==='poll'?c.no+' No votes (not penalized)':key==='war'?(c.noShows||0)+' confirmed no-shows':'Avg '+fmt(c.average??0),'stat-muted'));
 return td;
}
function details(m){
 const td=el('td'),section=el('details',null,'report-member-detail');
 section.append(el('summary','View evidence'));
 for(const [key,c] of Object.entries(m.categories)){
  const group=el('div',null,'report-evidence-group');
  group.append(el('strong',names[key]));
  if(!c.entries.length)group.append(el('p','No recorded evidence','stat-muted'));
  else for(const r of c.entries){
   let label=r.date+' · ';
   if(key==='poll')label+=(r.event||'Poll')+' · '+r.response;
   else if(key==='war')label+=r.event+' · '+r.status+(r.note?' · '+r.note:'');
   else label+=fmt(r.points)+(key==='ds'?' · Team '+String(r.team).toUpperCase():'');
   group.append(el('p',label,'stat-muted'));
  }
  section.append(group);
 }
 if(m.reviewStart)section.append(el('p','Review history begins '+m.reviewStart,'stat-muted'));
 const edit=el('button','Record evidence','stat-button');edit.type='button';edit.disabled=!data.attendanceAvailable;
 edit.addEventListener('click',()=>{$('watch-member').value=m.id;$('watch-evidence-box').open=true;$('watch-evidence-box').scrollIntoView({block:'nearest'});});
 section.append(edit);td.append(section);return td;
}
function render(){
 if(!data)return;
 const root=$('watch-rows'),summary=$('watch-summary');root.replaceChildren();summary.replaceChildren();
 const rows=data.rows,search=$('watch-search').value.toLowerCase().trim(),filter=$('watch-filter').value;
 for(const [label,value] of [['Active members',rows.length],['Priority review',rows.filter(m=>m.level==='priority').length],['Multiple concerns',rows.filter(m=>m.domains>=2).length],['DS participation recorded',rows.filter(m=>m.categories.ds.recorded>0).length]]){
  const box=el('div',null,'stat-card');box.append(el('strong',value),el('p',label,'stat-muted'));summary.append(box);
 }
 const visible=rows.filter(m=>(!search||m.name.toLowerCase().includes(search))&&(filter==='all'||filter==='all-flags'&&m.flags.length||filter==='multi'&&m.domains>=2));
 for(const m of visible){
  const tr=el('tr'),td=el('td');
  td.append(el('strong',m.name),el('p',levels[m.level]+' · '+m.risk+'/100 risk',m.level==='priority'?'report-low':'stat-muted'),el('small',m.domains+' independent categories · '+m.flags.length+' signals','stat-muted'));
  tr.append(td,...['weekly','daily','war','poll','donation','ds'].map(k=>metric(m,k)),details(m));root.append(tr);
 }
 if(!visible.length){const tr=el('tr'),td=el('td','No members match. Select All flagged members or All active members.','stat-muted');td.colSpan=8;tr.append(td);root.append(tr)}
}
async function load(){
 if(busy)return;busy=true;$('watch-refresh').disabled=true;$('watch-status').textContent='Loading latest saved evidence…';
 try{
  const response=await fetch('/api/r4-stats?watchlist=1&donation='+encodeURIComponent($('watch-donation').value),{cache:'no-store'});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Watchlist unavailable');
  data=result;
  const selected=$('watch-member').value;$('watch-member').replaceChildren(...[...data.rows].sort((a,b)=>a.name.localeCompare(b.name)).map(m=>{const opt=el('option',m.name);opt.value=m.id;return opt}));
  if(data.rows.some(m=>m.id===selected))$('watch-member').value=selected;
  $('watch-date').max=data.today;$('watch-date').value||=data.to;
  $('watch-save').disabled=!data.attendanceAvailable;
  $('watch-status').textContent=data.from+' to '+data.to+' (ST). Completed weekly records only. Backup: '+(data.backupAt?new Date(data.backupAt).toLocaleString():'unknown')+'. '+data.pollCount+' finalized polls. '+(data.attendanceAvailable?'Verified war evidence only.':'War attendance storage not enabled; missing attendance is unknown.')+(data.unmatched.length?' '+data.unmatched.length+' archived or unmatched source names excluded.':'');
  render();
 }catch(e){data=null;$('watch-rows').replaceChildren();$('watch-summary').replaceChildren();$('watch-save').disabled=true;$('watch-status').textContent=e.message}
 finally{busy=false;$('watch-refresh').disabled=false}
}
function evidenceOptions(){
 const isReset=$('watch-kind').value==='review_start';$('watch-event').disabled=isReset;$('watch-event').required=!isReset;
 const options=isReset?[['reset','Start new review history'],['unknown','Clear this reset']]:[['attended','Attended'],['missed','Confirmed missed, unexcused'],['no_show','Confirmed committed no-show'],['excused','Excused'],['unknown','Unknown / clear evidence']];
 $('watch-attendance').replaceChildren(...options.map(([value,label])=>{const opt=el('option',label);opt.value=value;return opt}));
}
$('watch-refresh').addEventListener('click',load);
$('watch-donation').addEventListener('change',load);
$('watch-filter').addEventListener('change',render);
$('watch-search').addEventListener('input',render);
$('watch-kind').addEventListener('change',evidenceOptions);evidenceOptions();
$('watch-evidence-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!data?.attendanceAvailable||busy)return;
 $('watch-save').disabled=true;
 try{
  const response=await fetch('/api/r4-stats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'watchlist_evidence',member_id:$('watch-member').value,event_date:$('watch-date').value,kind:$('watch-kind').value,event:$('watch-event').value,status:$('watch-attendance').value,note:$('watch-note').value})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Evidence could not be saved');
  $('watch-note').value='';await load();
 }catch(e){$('watch-status').textContent=e.message}
 finally{$('watch-save').disabled=!data?.attendanceAvailable}
});
load();
