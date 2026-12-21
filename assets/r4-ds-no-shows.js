import {isDsFriday,latestDsFriday} from './r4-ds-csv.mjs?v=20261220-fridays';
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const node=document.createElement(tag);if(value!=null)node.textContent=String(value);if(cls)node.className=cls;return node};
const today=()=>new Date(Date.now()-7200000).toISOString().slice(0,10);
const dateAdd=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
let data=null,busy=false,loaded=false;
function render(){
 if(!data)return;
 const root=$('ds-noshow-list');root.replaceChildren();
 const q=$('ds-noshow-search').value.toLowerCase().trim(),cleared=$('ds-noshow-cleared').checked;
 const rows=data.rows.filter(r=>(cleared||r.status==='confirmed')&&r.name.toLowerCase().includes(q));
 if(!rows.length){root.append(el('p','No matching records.','stat-muted'));return}
 for(const r of rows){
  const row=el('div',null,'ds-noshow-row'),info=el('div');
  info.append(el('strong',r.name),el('p',r.event_date+' · Team '+r.team.toUpperCase()+' · '+(r.status==='cleared'?'Cleared':'Confirmed no-show'),'stat-muted'));
  if(r.note)info.append(el('p',r.note));
  info.append(el('small','Last updated by '+r.updated_by,'stat-muted'));row.append(info);
  if(r.status==='confirmed'){
   const actions=el('div',null,'ds-noshow-actions');
   const edit=el('button','Edit','stat-button');edit.type='button';
   edit.onclick=()=>{if(!data.members.some(m=>m.id===r.member_id)){setStatus('Archived player: clear the entry instead.');return}
    $('ds-noshow-date').value=r.event_date;$('ds-noshow-team').value=r.team;$('ds-noshow-member').value=r.member_id;$('ds-noshow-note').value=r.note||'';$('ds-noshow-confirm').checked=false;$('ds-noshow-form').scrollIntoView({block:'center'});};
   const clear=el('button','Clear','stat-button');clear.type='button';
   clear.onclick=()=>{if(window.confirm('Clear this confirmed no-show? The audit record will be retained.'))void save({...r,status:'cleared',note:r.note})};
   actions.append(edit,clear);row.append(actions);
  }
  root.append(row);
 }
}
function setStatus(msg){$('ds-noshow-status').textContent=msg}
async function request(url,options){const response=await fetch(url,{cache:'no-store',...options});const result=await response.json();if(!response.ok)throw Error(result.error||'Request failed');return result}
async function load(){
 if(busy)return;busy=true;setStatus('Loading no-show records…');
 try{
  const params=new URLSearchParams({ds_no_shows:'1'});
  for(const [key,id] of [['from','ds-noshow-from'],['to','ds-noshow-to'],['team','ds-noshow-filter-team']])if($(id).value)params.set(key,$(id).value);
  data=await request('/api/r4-stats?'+params);
  const select=$('ds-noshow-member'),old=select.value,placeholder=el('option','Choose a member');placeholder.value='';
  select.replaceChildren(placeholder,...data.members.slice().sort((a,b)=>a.display_name.localeCompare(b.display_name)).map(m=>{const o=el('option',m.display_name);o.value=m.id;return o}));
  if(data.members.some(m=>m.id===old))select.value=old;
  loaded=true;setStatus(data.rows.filter(r=>r.status==='confirmed').length+' confirmed records in this date range.');render();
 }catch(e){setStatus(e.message);loaded=false}
 finally{busy=false}
}
async function save(r){
 if(busy)return;if(r.status==='confirmed'&&!isDsFriday(r.event_date)){setStatus('Choose the Friday DS match date.');return}busy=true;$('ds-noshow-save').disabled=true;
 try{await request('/api/r4-stats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'ds_no_show',member_id:r.member_id,event_date:r.event_date,team:r.team,status:r.status,note:r.note,confirmed:r.confirmed===true})});
 $('ds-noshow-confirm').checked=false;$('ds-noshow-note').value='';busy=false;await load();setStatus(r.status==='cleared'?'Record cleared.':'No-show saved.');
 }catch(e){setStatus(e.message)}
 finally{busy=false;$('ds-noshow-save').disabled=false}
}
const now=today();$('ds-noshow-date').max=latestDsFriday(now);$('ds-noshow-date').value=latestDsFriday(now);$('ds-noshow-date').min='2025-01-03';$('ds-noshow-date').step='7';$('ds-noshow-from').value=dateAdd(now,-28);$('ds-noshow-to').value=now;
$('ds-noshow-form').addEventListener('submit',e=>{e.preventDefault();void save({member_id:$('ds-noshow-member').value,event_date:$('ds-noshow-date').value,team:$('ds-noshow-team').value,note:$('ds-noshow-note').value,status:'confirmed',confirmed:$('ds-noshow-confirm').checked})});
$('ds-noshow-refresh').addEventListener('click',load);
$('ds-noshow-reset').addEventListener('click',()=>{for(const id of ['ds-noshow-from','ds-noshow-to','ds-noshow-filter-team','ds-noshow-search'])$(id).value='';$('ds-noshow-cleared').checked=false;void load()});
for(const id of ['ds-noshow-from','ds-noshow-to','ds-noshow-filter-team'])$(id).addEventListener('change',load);
$('ds-noshow-search').addEventListener('input',render);$('ds-noshow-cleared').addEventListener('change',render);
const tab=$('tab-ds');
const activate=()=>{if(!tab.hidden&&!loaded&&!busy){const match=$('ds-date')?.value;if(isDsFriday(match)&&match<=now)$('ds-noshow-date').value=match;void load()}};
new MutationObserver(activate).observe(tab,{attributes:true,attributeFilter:['hidden']});activate();
