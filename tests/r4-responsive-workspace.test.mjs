import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {statsViews,toolsFor,defaultFocus,statsTabForFocus} from '../assets/r4-workspace-nav-model.mjs';
import {workspaceHome} from '../lib/r4-workspace-home.mjs';
test('HQ links directly to protected working tools without intermediate category pages',()=>{const h=workspaceHome('utw','r4');assert.match(h,/href="\/r4-polls"/);assert.match(h,/href="\/r4-stats\?tab=trains"/);assert.doesNotMatch(h,/href="[^"]+section=trains"/);});
test('responsive navigation model has distinct focused train and DS subviews and preserves VON restrictions',()=>{assert.equal(defaultFocus(statsViews.trains,''),'train-assign');assert.equal(statsTabForFocus('train-calendar'),'trains');assert.equal(statsTabForFocus('ds-upload'),'ds');assert.doesNotMatch(JSON.stringify(toolsFor('von')),/r4-stats|r4-polls|r4-reports/);});
test('all focused stats views have real markup targets; navigation hides without changing native hidden state',()=>{const html=readFileSync(new URL('../lib/r4-stats-page.mjs',import.meta.url),'utf8');for(const views of Object.values(statsViews))for(const [key,,id] of views)assert.ok(html.includes('id="'+id+'"'),key+' target '+id);const js=readFileSync(new URL('../assets/r4-workspace-nav.js',import.meta.url),'utf8');assert.match(js,/toggleAttribute\('data-r4-view-hidden'/);assert.match(js,/position:sticky/);assert.match(js,/Choose R4 tool or section/);});
