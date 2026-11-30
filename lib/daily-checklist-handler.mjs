import {sessionUser} from './r4-auth.mjs';
import {seasonValid,validateTasks,serverDay} from '../assets/daily-checklist-core.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const isEditor=u=>u&&['admin','r4'].includes(u.role);
async function db(params,opt={}){
 const url=process.env.SUPABASE_URL?.replace(/\/$/,''),key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)throw Error('Database unavailable');
 const r=await fetch(url+'/rest/v1/utw_daily_checklists'+(params?'?'+new URLSearchParams(params):''),{...opt,headers:{apikey:key,'Content-Type':'application/json',...opt.headers},signal:AbortSignal.timeout(15000)});
 if(!r.ok){if(r.status===409)return null;throw Error('Checklist storage unavailable')}
 return r.json();
}
export async function checklistGet(request){
 try{
  const admin=new URL(request.url).searchParams.get('edit')==='1';
  if(admin&&!isEditor(await sessionUser(request)))return json({error:'UTW R4 sign-in required'},403);
  const rows=await db({select:admin?'season,tasks,revision,updated_at,updated_by':'season,tasks,revision,updated_at',order:'season.asc',limit:'200'});
  if(!Array.isArray(rows))throw Error('Invalid checklist data');
  return json({lists:rows.map(r=>admin?r:{season:r.season,tasks:r.tasks.filter(t=>t.active).map(({id,name,cat,active,days,note,start,end,profession})=>({id,name,cat,active,days,note,start,end,profession})),revision:r.revision,updated_at:r.updated_at}),serverDay:serverDay()});
 }catch{return json({error:'Checklist currently unavailable. Try refreshing.'},503)}
}
export async function checklistPost(request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid origin'},403);
 try{
  const actor=await sessionUser(request);
  if(!isEditor(actor))return json({error:'UTW R4 sign-in required'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required'},415);
  const raw=await request.text();if(raw.length>100000)return json({error:'Checklist too large'},413);
  let body,tasks;
  try{body=JSON.parse(raw);if(!seasonValid(body.season)||!Number.isInteger(body.revision)||body.revision<0)throw Error('Choose a valid season and revision.');tasks=validateTasks(body.tasks)}catch(e){return json({error:e.message},400)}
  const data={season:body.season,tasks,revision:body.revision+1,updated_at:new Date().toISOString(),updated_by:String(actor.username||actor.display_name||'R4').slice(0,80)};
  const saved=await db(body.revision?{season:'eq.'+body.season,revision:'eq.'+body.revision}:null,{method:body.revision?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(data)});
  if(!Array.isArray(saved)||saved.length!==1)return json({error:'Another R4 has published a change. Refresh before editing again.'},409);
  return json({list:saved[0]});
 }catch{return json({error:'Unable to publish the checklist. Try again.'},503)}
}
