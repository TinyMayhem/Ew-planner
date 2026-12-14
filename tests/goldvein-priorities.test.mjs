import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {validateGoldveinPlan,renderGoldvein} from '../api/goldvein.mjs';
const state=data=>({servers:['1395','45','3'],markers:[],data});
test('legacy plans retain primary assignment, notes and status with empty optional backups',()=>{const p=validateGoldveinPlan(state({'G-6':{server:'0',alliance:'UTW',note:'Hold',status:'Hold'}}));assert.deepEqual(p.data['G-6'],{server:'0',alliance:'UTW',secondary:{server:'',alliance:''},tertiary:{server:'',alliance:''},note:'Hold',status:'Hold'});assert.equal(Object.keys(p.data).length,41);});
test('backup assignments persist separately and may share a server',()=>{const p=validateGoldveinPlan(state({'G-6':{server:'0',alliance:'UTW',secondary:{server:'0',alliance:'VON'},tertiary:{server:'1',alliance:'ALLY'}}}));assert.deepEqual(p.data['G-6'].secondary,{server:'0',alliance:'VON'});assert.deepEqual(p.data['G-6'].tertiary,{server:'1',alliance:'ALLY'});assert.deepEqual(validateGoldveinPlan(p),p);});
test('invalid server slots and oversized backup tags are sanitized',()=>{const p=validateGoldveinPlan(state({Palace:{secondary:{server:'9',alliance:'a'.repeat(100)},tertiary:null}}));assert.equal(p.data.Palace.secondary.server,'');assert.equal(p.data.Palace.secondary.alliance.length,20);assert.deepEqual(p.data.Palace.tertiary,{server:'',alliance:''});});
test('protected planner client parses and includes assignment edit, save, filtering and PNG export',async()=>{assert.equal(renderGoldvein(null).status,303);const response=renderGoldvein({active:true,role:'r4'});const html=await response.text();const script=html.split('<script>')[1].split('</script>')[0];new vm.Script(script);assert.match(script,/backupField\(d,'secondary'/);assert.match(script,/backupField\(d,'tertiary'/);assert.match(script,/version:2,revision,state/);assert.match(script,/backup\(d\)\.some/);assert.match(script,/FULL ASSIGNMENTS/);const ctx=vm.createContext({});vm.runInContext(script.slice(0,script.indexOf('function render()'))+";filter='1';globalThis.sample={server:'0',alliance:'UTW',secondary:{server:'1',alliance:'ALLY'},tertiary:{server:'0',alliance:'VON'}};globalThis.match=shown(sample);globalThis.saved=state().data['G-6'];globalThis.summary=assignmentSummary(sample);",ctx);assert.equal(ctx.match,true);assert.match(ctx.summary,/2: Server 2 ALLY/);assert.match(ctx.summary,/3: 1395 VON/);assert.ok(ctx.saved.secondary);});

test('each server map version makes its own active primary buildings green without changing assignments',async()=>{
 const html=await renderGoldvein({active:true,role:'r4'}).text();
 const script=html.split('<script>')[1].split('</script>')[0];
 const ctx=vm.createContext({});
 vm.runInContext(script.slice(0,script.indexOf('function render()'))+`;globalThis.results=['0','1','2','all'].map(view=>{perspective=view;const before=JSON.stringify(state());const colors=['0','1','2'].map(server=>palette({server,w:1,y:20})[0]);const lockedColor=palette({server:'0',w:2,y:20})[0];south=false;const delayedColor=palette({server:'0',w:1,y:80})[0];south=true;return {view,colors,lockedColor,delayedColor,unchanged:before===JSON.stringify(state())}});`,ctx);
 for(const r of ctx.results){assert.equal(new Set(r.colors).size,3);if(r.view!=='all')assert.equal(r.colors[+r.view],'#245a2b');assert.equal(r.lockedColor,'#45494e');assert.equal(r.delayedColor,'#45494e');assert.equal(r.unchanged,true);}
 assert.match(html,/id="perspective"/);
 assert.match(script,/MAP VERSION:/);
 assert.match(script,/Goldvein-Defender-.*exportVersion/);
});
