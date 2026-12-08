import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GET,POST} from '../api/infographics.mjs';
import {sortInfographics} from '../assets/infographics-sort.mjs';
import {sessionToken} from '../lib/buddies.mjs';
import {signedCookie,passwordHash} from '../lib/r4-auth.mjs';
test('private uploads, public downloads and only populated seasons',async()=>{
 process.env.SUPABASE_URL='https://storage.test';process.env.SUPABASE_SECRET_KEY='test';process.env.UTW_SESSION_SECRET='test-session-secret-at-least-32-characters';
 const tiny={id:'00000000-0000-4000-8000-000000000001',username:'tiny',role:'admin',active:true,must_change_password:false,session_version:1,password_hash:passwordHash('tiny-test-password')};
 const other={...tiny,id:'00000000-0000-4000-8000-000000000002',username:'other',role:'r4'};
 const old=global.fetch,objects=new Map();let bucket=false;
 global.fetch=async(url,options={})=>{const path=new URL(url).pathname;if(path.endsWith('/utw_r4_accounts')){const q=new URL(url).searchParams;return Response.json([tiny,other].filter(a=>q.get('id')==='eq.'+a.id||q.get('username')==='eq.'+a.username));}assert.ok(path.includes('utw-infographics')||path.endsWith('/bucket')||path.endsWith('/utw_buddy_rate_limit'));
 if(path.endsWith('/utw_buddy_rate_limit'))return Response.json(1);
 if(path.endsWith('/bucket')){bucket=true;return Response.json({});}
 if(path.endsWith('/bucket/utw-infographics'))return Response.json(bucket?{}:{message:'not found'},{status:bucket?200:404});
 if(path.includes('/object/list/')){const {prefix}=JSON.parse(options.body);return Response.json(prefix? [...objects.keys()].filter(k=>k.startsWith(prefix)).map(k=>({name:k.slice(prefix.length),metadata:{size:8}})):[{name:'season-5'},{name:'season-6'},{name:'general'}]);}
 if(options.method==='DELETE'){for(const k of JSON.parse(options.body).prefixes)objects.delete(k);return Response.json({});}
 const key=path.split('utw-infographics/')[1];if(options.method==='POST'){objects.set(key,options.body);return Response.json({});}return new Response(objects.get(key),{status:objects.has(key)?200:404});};
 const req=(body,cookie)=>new Request('https://utw.test/api/infographics',{method:'POST',headers:{origin:'https://utw.test',...(cookie?{cookie}:{})},body});
 try{
 const form=new FormData();form.set('title','Tiny’s plans');form.set('season','5');form.set('file',new Blob([new Uint8Array([137,80,78,71,13,10,26,10])]),'plan.png');
 assert.equal((await POST(req(form))).status,401);
 const login=await POST(new Request('https://utw.test/api/infographics',{method:'POST',headers:{origin:'https://utw.test','content-type':'application/json'},body:JSON.stringify({action:'login',password:'tiny-test-password'})}));assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/^utw_r4_user=/);
 assert.equal((await POST(req(form,'utw_admin='+sessionToken()))).status,401);
 assert.equal((await POST(req(form,'utw_r4_user='+signedCookie(other)))).status,401);
 const cookie='utw_r4_user='+signedCookie(tiny);const upload=await POST(req(form,cookie));assert.equal(upload.status,201);const {path}=await upload.json();
 const listing=await (await GET(new Request('https://utw.test/api/infographics'))).json();assert.deepEqual(listing.seasons,[5]);assert.equal(listing.files[0].title,'Tiny’s plans');assert.equal(listing.admin,false);
 const general=new FormData();general.set('title','Decor Bonus 101');general.set('season','general');general.set('file',new Blob([new Uint8Array([137,80,78,71,13,10,26,10])]),'decor.png');
 const generalUpload=await POST(req(general,cookie));assert.equal(generalUpload.status,201);const {path:generalPath}=await generalUpload.json();assert.ok(generalPath.startsWith("general/"));
 const generalListing=await (await GET(new Request('https://utw.test/api/infographics'))).json();assert.deepEqual(generalListing.seasons,[5,null]);assert.ok(generalListing.files.some(f=>f.season===null&&f.title==='Decor Bonus 101'));
 const download=await GET(new Request('https://utw.test/api/infographics?file='+encodeURIComponent(path)+'&download=1'));assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/^attachment/);assert.equal((await download.arrayBuffer()).byteLength,8);
 assert.equal((await GET(new Request('https://utw.test/api/infographics?file=other-bucket/file.pdf'))).status,400);
 const removal=new Request('https://utw.test/api/infographics',{method:'POST',headers:{origin:'https://utw.test',cookie,'content-type':'application/json'},body:JSON.stringify({action:'remove',path})});assert.equal((await POST(removal)).status,200);const removeGeneral=new Request('https://utw.test/api/infographics',{method:'POST',headers:{origin:'https://utw.test',cookie,'content-type':'application/json'},body:JSON.stringify({action:'remove',path:generalPath})});assert.equal((await POST(removeGeneral)).status,200);assert.deepEqual((await (await GET(new Request('https://utw.test/api/infographics'))).json()).seasons,[]);
 }finally{global.fetch=old;}
});

test('infographic gallery sorts by upload date newest first across categories',()=>{
 const items=[
  {title:'A older general',season:null,uploadedAt:'2026-10-13T18:27:11Z'},
  {title:'B earliest live',season:5,createdAt:'2026-10-16T03:09:34Z'},
  {title:'C newer general',season:null,createdAt:'2026-11-01T17:15:38Z'},
  {title:'D newest season',season:5,createdAt:'2026-11-01T17:16:10Z'},
  {title:'Z undated',season:4},
  {title:'A undated',season:5}
 ];
 assert.deepEqual(sortInfographics(items).map(f=>f.title),[
  'D newest season','C newer general','B earliest live','A older general','Z undated','A undated'
 ]);
 assert.equal(items[0].title,'A older general','sort must not mutate original data');
});
