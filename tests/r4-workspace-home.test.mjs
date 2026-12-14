import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceHome,workspaceUrl,knownSection} from '../lib/r4-workspace-home.mjs';
test('HQ is a small navigation page, not a checklist',()=>{const html=workspaceHome('utw','r4');assert.match(html,/Command Centre tools/);assert.match(html,/section=checklist/);assert.match(html,/section=roles/);assert.doesNotMatch(html,/week-select|check-groups|r4-roles-list/);assert.equal(workspaceUrl('utw','trains'),'/r4-planner?alliance=utw&section=trains');});
test('VON navigation excludes private UTW member tools',()=>{const html=workspaceHome('von','von');assert.doesNotMatch(html,/Member Management|Train Desk|section=members|section=trains/);assert.equal(workspaceHome('von','von','members'),null);assert.match(workspaceHome('von','von','war'),/view=goldvein/);assert.equal(knownSection('invalid'),false);});
test('category links deep-link into existing protected tools',()=>{assert.match(workspaceHome('utw','r4','ds'),/r4-stats\?tab=ds/);assert.match(workspaceHome('utw','r4','members'),/tab=thp/);assert.match(workspaceHome('utw','admin'),/alliance=von/);assert.doesNotMatch(workspaceHome('utw','r4'),/alliance=von/);});
