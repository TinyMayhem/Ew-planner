const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const x=document.createElement(tag);if(value!==null&&value!==undefined)x.textContent=String(value);if(cls)x.className=cls;return x};
const fmt=x=>Number(x).toLocaleString('en-CA');
const names={weekly:'Weekly VS',daily:'Daily VS',war:'War attendance',poll:'Polls',donation:'Donations',ds:'Desert Storm'};
const levels={priority:'Priority review',review:'Review',monitor:'Single concern',none:'No repeated flags'};
let data=null,busy=false;
function metric(m,key){
 const c=m.categories[key],box=el('div',null,'watch-metric');
 box.append(el('small',names[key]));
 if(key==='ds'){box.append(el('strong',c.recorded?c.recorded+' played':'Not recorded'),el('small',c.recorded?'−'+m.dsCredit+' risk points':'No automatic penalty'));if(c.noShows?.length)box.append(el('small',c.noShows.length+' manually confirmed no-show record(s) · context only'));return box}
 if(!c.recorded){box.append(el('strong','Unknown'));if(key==='war'&&c.excused)box.append(el('small',c.excused+' excused'));return box}
 box.append(el('strong',c.misses+'/'+c.recorded+(key==='poll'?' unanswered':key==='war'?' missed':' below'),c.flag?'report-low':''));
 box.append(el('small',c.flag?'+'+c.points+' risk':key==='poll'?c.no+' No votes · neutral':key==='war'?(c.noShows||0)+' verified no-shows':'Avg '+fmt(c.average??0)));
 return box;
}
function details(m){
 const section=el('details',null,'watch-evidence');
 section.append(el('summary','Full evidence and dates'));const groups=el('div',null,'watch-evidence-grid');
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
  if(key==='ds')for(const r of c.noShows||[])group.append(el('p',r.date+' · Team '+String(r.team).toUpperCase()+' · Confirmed no-show'+(r.note?' · '+r.note:''),'stat-muted'));
  groups.append(group);
 }
 section.append(groups);if(m.reviewStart)section.append(el('p','Review history begins '+m.reviewStart,'stat-muted'));
 const edit=el('button','Record evidence','stat-button');edit.type='button';edit.disabled=!data.attendanceAvailable;
 edit.addEventListener('click',()=>{$('watch-member').value=m.id;$('watch-evidence-box').open=true;$('watch-evidence-box').scrollIntoView({block:'nearest'});});
 section.append(edit);return section;
}
function render(){
 if(!data)return;
 const root=$('watch-rows'),summary=$('watch-summary');root.replaceChildren();summary.replaceChildren();
 const rows=data.rows,search=$('watch-search').value.toLowerCase().trim(),filter=$('watch-filter').value;
 for(const [label,value] of [['Priority',rows.filter(m=>m.level==='priority').length],['Review',rows.filter(m=>m.level==='review').length],['Monitoring',rows.filter(m=>m.level==='monitor').length]]){
  const box=el('div',null,'watch-count');box.append(el('strong',value),el('span',label));summary.append(box);
 }
 const visible=rows.filter(m=>(!search||m.name.toLowerCase().includes(search))&&(filter==='all'||filter==='all-flags'&&m.flags.length||filter==='multi'&&m.domains>=2));
 for(const m of visible){
  const row=el('details',null,'watch-member'),head=el('summary',null,'watch-member-head'),identity=el('div',null,'watch-identity'),right=el('div',null,'watch-right');
  identity.append(el('strong',m.name),el('small',m.domains+' concern '+(m.domains===1?'category':'categories')));
  const tags=el('div',null,'watch-tags');
  for(const key of m.flags)tags.append(el('span',names[key],'watch-tag'));
  if(m.dsCredit)tags.append(el('span','DS +'+m.dsCredit,'watch-credit'));
  if(m.categories.ds.noShows?.length)tags.append(el('span','DS no-show record','watch-tag'));
  if(!m.flags.length&&!m.dsCredit)tags.append(el('span','No repeated flags','stat-muted'));
  right.append(el('span',levels[m.level],'watch-level watch-'+m.level),el('small',m.risk+'/100 risk'));
  head.append(identity,tags,right);row.append(head);
  const body=el('div',null,'watch-body'),metrics=el('div',null,'watch-metrics');
  for(const key of ['weekly','daily','war','poll','donation','ds'])metrics.append(metric(m,key));
  body.append(metrics,details(m));row.append(body);root.append(row);
 }
 if(!visible.length)root.append(el('p','No members match this view. Choose All flagged members or All active members to see more.','stat-muted watch-empty'));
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
  $('watch-status').textContent=data.from+' to '+data.to+' (ST). Completed weekly records only. Backup: '+(data.backupAt?new Date(data.backupAt).toLocaleString():'unknown')+'. '+data.pollCount+' finalized polls. '+(data.attendanceAvailable?'Verified war evidence only.':'War attendance storage not enabled; missing attendance is unknown.')+(data.unmatched.length?' '+data.unmatched.length+' unresolved source names.':'');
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
