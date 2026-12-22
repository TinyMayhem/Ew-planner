import test from 'node:test';
import assert from 'node:assert/strict';
import {signedCookie} from '../lib/r4-auth.mjs';
import {GET as planner,POST as plannerPost,authorizedAccess,authorizedAlliance,authorizedReadAccess,authorizedReadAlliance} from '../api/r4-planner.mjs';
import {GET as stats,POST as statsPost} from '../api/r4-stats.mjs';
import {GET as comments,POST as commentsPost} from '../api/r4-comments.mjs';
import {GET as goldvein,POST as goldveinPost} from '../api/goldvein.mjs';
import {GET as hive,POST as hivePost} from '../lib/r4-hive-handler.mjs';

const origin='https://utw.example';
const user={id:'d5cb31a8-4f4b-490b-8667-fb4383b5a106',username:'cranium',display_name:'Cranium',role:'von',utw_read_only:true,active:true,must_change_password:false,session_version:1};
const request=(path,body)=>new Request(origin+path,{method:body?'POST':'GET',headers:{cookie:'utw_r4_user='+signedCookie(user),origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});

test('selected VON reader can switch alliances and open UTW records, but cannot write UTW or shared records',async()=>{
 const env={...process.env},oldFetch=globalThis.fetch;
 process.env.UTW_SESSION_SECRET='test-session-secret-for-readonly-user';
 process.env.UTW_R4_PASSWORD='unused-shared-passcode';
 process.env.SUPABASE_URL='https://fake-db.example';
 process.env.SUPABASE_SECRET_KEY='test-secret';
 const writes=[];
 globalThis.fetch=async(input,options={})=>{
  const u=new URL(input),p=u.pathname;
  if(p.endsWith('/utw_r4_accounts'))return Response.json([user]);
  if(options.method&&options.method!=='GET'){writes.push(p);throw Error('Unexpected write: '+p)}
  if(p.endsWith('/utw_goldvein_plan'))return Response.json([{state:{},revision:1}]);
  if(p.endsWith('/utw_hive_map'))return Response.json([{state:{},revision:1}]);
  return Response.json([]);
 };
 try{
  assert.equal(await authorizedAccess(request('/r4-stats')),false);
  assert.equal(await authorizedReadAccess(request('/r4-stats')),true);
  assert.equal(await authorizedAlliance(request('/r4-planner'),'utw'),false);
  assert.equal(await authorizedReadAlliance(request('/r4-planner'),'utw'),true);
  assert.equal(await authorizedAlliance(request('/r4-planner'),'von'),true);
  const von=await planner(request('/r4-planner'));
  assert.equal(von.status,200);assert.match(await von.text(),/UTW · View only/);
  for(const path of ['/r4-planner?alliance=utw','/r4-planner?alliance=utw&section=checklist','/r4-planner?alliance=utw&section=roles']){
   const res=await planner(request(path));assert.equal(res.status,200,path);assert.match(await res.text(),/utw-view-only/,path);
  }
  for(const path of ['?view=1','?view=polls','?view=reports','?view=nicknames']){
   const res=await stats(request('/api/r4-stats'+path));assert.equal(res.status,200,path);assert.match(await res.text(),/UTW · View only/,path);
  }
  assert.equal((await stats(request('/api/r4-stats?view=polls_api'))).status,200);
  assert.equal((await stats(request('/api/r4-stats?view=audit'))).status,403);
  assert.equal((await stats(request('/api/r4-stats?audit=1'))).status,403);
  assert.equal((await comments(request('/api/r4-comments?checks=1&alliance=utw&week=0'))).status,200);
  assert.equal((await comments(request('/api/r4-comments?roles=1&alliance=utw'))).status,200);
  assert.equal((await comments(request('/api/r4-comments?alliance=utw&week=0'))).status,200);
  assert.equal((await hive(request('/r4-hive?data=1'))).status,200);
  assert.match(await (await hive(request('/r4-hive'))).text(),/View only/);
  assert.equal((await goldvein(request('/api/goldvein?data=1'))).status,200);
  assert.equal((await statsPost(request('/api/r4-stats',{action:'import'}))).status,401);
  assert.equal((await statsPost(request('/api/r4-stats?view=polls_api',{action:'create'}))).status,403);
  assert.equal((await statsPost(request('/api/r4-stats?daily_checklist=1',{action:'save'}))).status,403);
  assert.equal((await commentsPost(request('/api/r4-comments?checks=1',{alliance:'utw',action:'toggle',taskKey:'0-0-0',completed:true}))).status,403);
  assert.equal((await commentsPost(request('/api/r4-comments?roles=1',{alliance:'utw'}))).status,403);
  assert.equal((await commentsPost(request('/api/r4-comments',{alliance:'utw',taskKey:'0-0-0',author:'Test',body:'Test'}))).status,403);
  assert.equal((await commentsPost(request('/api/r4-comments?checks=1',{alliance:'von',action:'toggle',taskKey:'0-0-0',completed:true}))).status,403);
  assert.equal((await commentsPost(request('/api/r4-comments',{alliance:'von',taskKey:'0-0-0',author:'Test',body:'Test'}))).status,403);
  assert.equal((await hivePost(request('/r4-hive',{state:{}}))).status,401);
  assert.equal((await goldveinPost(request('/api/goldvein?data=1',{state:{}}))).status,403);
  assert.deepEqual(writes,[]);
  user.utw_read_only=false;
  assert.equal(await authorizedReadAccess(request('/r4-stats')),false);
  assert.equal((await planner(request('/r4-planner?alliance=utw'))).status,403);
  user.utw_read_only=true;user.active=false;
  assert.equal(await authorizedReadAccess(request('/r4-stats')),false);
 }finally{globalThis.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);user.active=true;user.utw_read_only=true}
});
