import {sessionUser} from '../lib/r4-auth.mjs';

const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
const endpoint='https://mcp.lastintel.io';
const allowed=new Set(['get_account','get_map_scan']);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const knownError=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,70}$/.test(x)?x:'provider_error';
export async function lastIntelRead(name,args,token,fetcher=fetch){
 if(!allowed.has(name))throw Error('read_only');
 if(!token)throw Error('token_not_configured');
 const response=await fetcher(endpoint,{method:'POST',redirect:'error',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':'2025-06-18'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('provider_http_'+response.status);
 const payload=await response.json();
 const result=payload?.result;
 if(payload?.error||!obj(result))throw Error('provider_protocol_error');
 const data=result.structuredContent;
 if(result.isError||!obj(data))throw Error(knownError(data?.code));
 return data;
}
const fields=rows=>[...new Set((Array.isArray(rows)?rows:[]).filter(obj).flatMap(Object.keys))].sort();
export function scanSummary(data){
 const counts=Object.fromEntries(Object.entries(obj(data.counts)?data.counts:{}).filter(([k,v])=>/^[a-z0-9_-]{1,60}$/i.test(k)&&Number.isSafeInteger(v)&&v>=0));
 return {warzone:Number.isSafeInteger(data.warzone)?data.warzone:null,scannedAt:typeof data.scannedAt==='string'&&Number.isFinite(Date.parse(data.scannedAt))?new Date(data.scannedAt).toISOString():null,counts,matched:Number.isSafeInteger(data.matched)?data.matched:null,sampleRows:Array.isArray(data.rows)?data.rows.length:0,fields:fields(data.rows)};
}
const accountSummary=data=>({plan:['free','pass'].includes(data.plan)?data.plan:'other',credits:Number.isSafeInteger(data.credits)?data.credits:null,scanUnit:Number.isSafeInteger(data.scanUnit)?data.scanUnit:null,scanPermission:Array.isArray(data.grantedScopes)&&data.grantedScopes.includes('scan:run')});
const admin=async request=>{const user=await sessionUser(request);return user?.active&&user.role==='admin'&&!user.must_change_password};
const page=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>UTW War Intel | Private diagnostic</title><style>body{background:#11151b;color:#edf2fa;font:16px system-ui;margin:0}main{max-width:800px;margin:auto;padding:24px}a{color:#ffda79}button{background:#253244;border:1px solid #9aa5b5;color:#fff;border-radius:8px;padding:12px;margin:8px 4px 8px 0;font:inherit;cursor:pointer}button:disabled{opacity:.6}pre{background:#1c2430;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:8px}p{line-height:1.5}</style></head><body><main><a href="/r4-planner">Back to R4 Command Centre</a><h1>War Intel · Private diagnostic</h1><p>Admin only. Tests the configured LastIntel connection and reads an existing paid scan of server 1395. No new scans, no credit spending, no storage or publication of player data.</p><button data-action="account">Test connection</button><button data-action="scan">Inspect existing 1395 scan</button><pre id="out" aria-live="polite">Ready. Choose a test.</pre><script>const out=document.getElementById('out');const buttons=[...document.querySelectorAll('button')];for(const b of buttons)b.onclick=async()=>{buttons.forEach(x=>x.disabled=true);out.textContent='Testing...';try{const r=await fetch('/api/war-intel-test',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:b.dataset.action})});const data=await r.json();out.textContent=JSON.stringify(data,null,2)}catch{out.textContent='Request failed. Check your R4 session.'}finally{buttons.forEach(x=>x.disabled=false)}};</script></main></body></html>`;
export async function GET(request){
 try{if(!await admin(request))return json({error:'UTW administrator access required'},403);return new Response(page,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})}catch{return json({error:'R4 authentication unavailable'},503)}
}
export async function POST(request){
 try{
  if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid origin'},403);
  if(!await admin(request))return json({error:'UTW administrator access required'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Invalid request'},400);
  const raw=await request.text();if(raw.length>256)return json({error:'Invalid request'},400);
  let body;try{body=JSON.parse(raw)}catch{return json({error:'Invalid request'},400)}
  if(!['account','scan'].includes(body?.action))return json({error:'Unsupported action'},400);
  const token=process.env.LASTINTEL_API_TOKEN;
  if(!token)return json({error:'LASTINTEL_API_TOKEN is not configured in this deployment'},503);
  const account=accountSummary(await lastIntelRead('get_account',{},token));
  if(body.action==='account')return json({connected:true,account});
  if(!account.scanPermission)return json({connected:true,account,error:'Token requires scan:run permission'},403);
  const base=await lastIntelRead('get_map_scan',{warzone:1395,kind:'base',limit:100},token);
  const result={connected:true,account,base:scanSummary(base),creditsSpent:0};
  if(Number(base.counts?.army)>0&&typeof base.scannedAt==='string'){
   try{result.army=scanSummary(await lastIntelRead('get_map_scan',{warzone:1395,scannedAt:base.scannedAt,kind:'army',limit:100},token))}catch(e){result.army={error:knownError(e.message)}}
  }
  return json(result);
 }catch(e){return json({error:knownError(e.message)},502)}
}
