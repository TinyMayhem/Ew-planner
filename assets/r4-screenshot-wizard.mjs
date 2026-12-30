import {parseRankLines,matchRoster,autoVerifyRosterRow,normalizeIgn,validateConfirmedRows,groupScreenshotRows} from './r4-ocr-parser.mjs?version=auto90-v1-20261106';
import {scanRankingScreenshot} from './r4-ocr-browser.mjs?version=nickname-v6-20261104';
import {languagesForOcr,describeLanguagePacks,OCR_LANGUAGE_MODES} from './r4-ocr-languages.mjs?version=scan-v4-20261104';
import {DS_TEAM_MAX,isDsFriday,latestDsFriday} from './r4-ds-csv.mjs?v=20261220-fridays';
import {resolvePollOcrName,rankPollMemberMatches} from './r4-poll-parser.mjs';
import {weekStart,validTarget} from './r4-csv-utils.mjs';

// The scanner works in the browser. Screenshots leave the device only for DS evidence.
const $=id=>document.getElementById(id);
const node=(tag,content,cls)=>{const e=document.createElement(tag);if(content!==undefined&&content!==null)e.textContent=String(content);if(cls)e.className=cls;return e};
const hint=(where,message,error=false)=>{where.textContent=message;where.classList.toggle('error',error)};
const tesseractUrl='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let runtime=null,loading=null;
async function loadOcr(){
 if(runtime)return runtime;
 if(!loading)loading=new Promise((resolve,reject)=>{
  const js=document.createElement('script');js.src=tesseractUrl;js.async=true;
  js.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(Error('OCR library did not initialize'));
  js.onerror=()=>reject(Error('OCR could not load. Check the internet connection and try again.'));
  document.head.append(js);
 }).catch(error=>{loading=null;throw error});
 runtime=await loading;return runtime;
}
async function compressEvidence(file){
 if(file.size<=4*1024*1024&&['image/png','image/jpeg','image/webp'].includes(file.type))return file;
 const image=await createImageBitmap(file);
 const canvas=document.createElement('canvas'),scale=Math.min(1,1600/image.width,2200/image.height);
 canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close?.();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.78));
 if(!blob||blob.size>4*1024*1024)throw Error('Screenshot is too large for evidence. Choose a smaller screenshot.');
 return new File([blob],'ds-evidence.jpg',{type:'image/jpeg'});
}
function selectMembers(members,selected=''){
 const select=document.createElement('select');select.append(new Option('Not selected',''));
 for(const m of members)select.append(new Option(m.display_name,m.id));
 select.value=selected;return select;
}
function makeRowCard({image,row,index,group,roster,aliases,redraw,updateStatus,dsTeam=false}){
 const card=node('article',null,'ocr-member-card'+(row.confirmed?' ocr-verified':' ocr-uncertain'));
 const header=node('div',null,'ocr-member-head');
 const rowTitle=node('strong','Row '+(index+1)+(row.pinned?' · Green pinned rank':'')+(row.autoMatched?' · Auto-checked (90%+ name match)':row.confirmed?' · Verified':' · Tap to verify'));header.append(rowTitle);
 if(row.preview){
  const link=document.createElement('a');link.href=row.preview;link.target='_blank';link.rel='noopener noreferrer';
  link.title='Open enlarged copy of this game row';link.className='ocr-row-sample';
  const picture=document.createElement('img');picture.src=row.preview;picture.alt='Original game row showing the name and score';picture.loading='lazy';
  link.append(picture);card.append(header,link);
 }else card.append(header);
 if(group.conflict){
  const scores=group.conflictScores.map(n=>n===null?'unreadable':Number(n).toLocaleString('en-CA')).join(' / ');
  card.append(node('p','Score conflict for '+row.name+': '+scores+'. Check each screenshot, then correct or remove the wrong entry.','ocr-conflict-note'));
 }
 if(group.occurrences.length>1){
  const screenshots=new Set(group.occurrences.map(item=>item.imageIndex)).size;
  card.append(node('p','Duplicate, counted once · '+group.occurrences.length+' matching rows across '+screenshots+' screenshot'+(screenshots===1?'':'s')+'. Verify this player just once.','ocr-overlap-note'));
  const more=node('details',null,'ocr-overlap-sources');
  more.append(node('summary','See '+(group.occurrences.length-1)+' other matching row'+(group.occurrences.length===2?'':'s')));
  for(const item of group.occurrences.slice(1)){
   const source=node('div',null,'ocr-overlap-source');
   source.append(node('small','Screenshot '+(item.imageIndex+1)+' · row '+(item.index+1)+' · '+item.image.file.name));
   if(item.row.preview){
    const link=document.createElement('a');link.href=item.row.preview;link.target='_blank';link.rel='noopener noreferrer';
    const picture=document.createElement('img');picture.src=item.row.preview;picture.alt='Duplicate game row with the same name and points';picture.loading='lazy';
    link.append(picture);source.append(link);
   }
   more.append(source);
  }
  card.append(more);
 }
 const match=matchRoster(row.name,roster,aliases);
 const ocrMatch=matchRoster(row.ocrGuess||'',roster,aliases);
 const fields=node('div',null,'ocr-member-fields'),nameLabel=node('label',null,'ocr-member-field');
 nameLabel.append(node('span','Member name'));
 const inputName=document.createElement('input');inputName.value=row.name||'';inputName.maxLength=60;
 inputName.placeholder='Find member from roster';inputName.setAttribute('list','ocr-names');
 inputName.setAttribute('aria-label','Member name for screenshot row '+(index+1));
 const hintName=row.matchType==='suggested'?
  'Check OCR guess "'+(row.ocrGuess||'')+'" against '+(row.name||'the roster'):
  row.ocrGuess&&ocrMatch.type==='unknown'?
  'Unmatched OCR text: '+row.ocrGuess+' · select correct roster name':
  match.type==='exact'&&/[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(row.name)?
  'East Asian name found in roster. Verify every character.':
  match.type==='exact'?'Matched UTW roster':
  match.type==='suggested'?'Possible roster name: '+match.name:
  row.ocrGuess?'OCR could not match: '+row.ocrGuess:'Name could not be read. Choose from roster.';
 nameLabel.append(inputName,node('small',hintName,'ocr-match'));
 if(!row.name&&row.ocrGuess)nameLabel.append(node('small','Use the screenshot above to select the correct name.','report-low'));
 fields.append(nameLabel);
 const scoreLabel=node('label',null,'ocr-member-field');scoreLabel.append(node('span','Points / donations'));
 const inputScore=document.createElement('input');inputScore.type='text';inputScore.inputMode='numeric';
 inputScore.value=row.points===null?'':String(row.points);inputScore.setAttribute('aria-label','Score for screenshot row '+(index+1));
 scoreLabel.append(inputScore);
 if(row.needsScoreCheck)scoreLabel.append(node('small','Score needs a careful check','ocr-match'));
 fields.append(scoreLabel);card.append(fields);
 const controls=node('div',null,'ocr-member-controls');
 const label=node('label',null,'ocr-check'),checkbox=document.createElement('input');
 checkbox.type='checkbox';checkbox.checked=!!row.confirmed;
 const checkText=node('span',row.autoMatched?'Auto-checked: review name + score':row.confirmed?'Verified name + score':'Tap to verify name + score');
 label.append(checkbox,checkText);
 controls.append(label);
 if(match.type==='suggested'){
  const fix=node('button','Use '+match.name,'stat-button');fix.type='button';
  fix.onclick=()=>{row.name=match.name;row.confirmed=false;redraw()};
  controls.append(fix);
 }
 const remove=node('button','Remove wrong row','stat-button');remove.type='button';
 remove.onclick=()=>{row.deleted=true;redraw()};
 controls.append(remove);
 if(!row.confirmed){
  const pick=node('button','Pick from UTW roster','stat-button');pick.type='button';
  pick.addEventListener('click',()=>{
   if(card.querySelector('.ocr-roster-picker'))return;
   const box=node('div',null,'ocr-roster-picker'),selection=document.createElement('select');
   selection.setAttribute('aria-label','Choose player for row '+(index+1));
   selection.append(new Option('Select correct player…',''));
   const ordered=dsTeam?rankPollMemberMatches(row.ocrGuess||row.name,roster,aliases).map(x=>roster.find(m=>m.id===x.id)).filter(Boolean):roster;
   for(const member of ordered)selection.append(new Option(member.display_name,member.id));
   const apply=node('button','Use selected player','stat-button');apply.type='button';
   apply.addEventListener('click',()=>{
    const selected=roster.find(m=>m.id===selection.value);
    if(!selected)return;
    row.name=selected.display_name;row.confirmed=false;redraw();
   });
   box.append(selection,apply);card.append(box);
  });
  controls.append(pick);
 }
 card.append(controls);
 inputName.addEventListener('change',()=>{
  row.name=inputName.value.trim();row.autoMatched=false;const m=matchRoster(row.name,roster,aliases);
  if(m.type==='exact'){row.name=m.name;inputName.value=m.name}
  row.confirmed=false;redraw();
 });
 inputScore.addEventListener('change',()=>{
  row.points=inputScore.value.trim().replace(/[ ,]/g,'');
  row.needsScoreCheck=false;row.confirmed=false;row.autoMatched=false;redraw();
 });
 checkbox.addEventListener('change',()=>{
  row.confirmed=checkbox.checked;row.autoMatched=false;
  if(row.confirmed&&(!row.name||row.points===null||row.points===undefined||String(row.points).trim()==='')){
   row.confirmed=false;checkbox.checked=false;
  }
  card.classList.toggle('ocr-uncertain',!row.confirmed);
  card.classList.toggle('ocr-verified',row.confirmed);
  checkText.textContent=row.confirmed?'Verified name + score':'Tap to verify name + score';
  rowTitle.textContent='Row '+(index+1)+(row.pinned?' · Green pinned rank':'')+(row.confirmed?' · Verified':' · Tap to verify');
  updateStatus();
 });
 return card;
}
export function initScreenshotWizard({getMembers,getAliases,getSeason,reload,submit,today}){
 const root=$('ocr-wizard');if(!root)return;
 let images=[],busy=false,lastSaved=null,historyBusy=false;
 root.innerHTML='<p class="ocr-current-build"><strong>SCANNER v5.3 · OVERLAP REVIEW</strong> · Game-row previews + quality checking. If you still see the old Member name / Score table, refresh this page.</p><div class="ocr-start"><div class="stat-fields"><label>1. What are you uploading?<select id="ocr-type"><option value="vs_daily">VS daily scores</option><option value="vs_weekly">VS weekly totals</option><option value="donations_weekly">Weekly donations</option><option value="ds_team_a">DS Team A · full scores</option><option value="ds_team_b">DS Team B · full scores</option></select></label><label>2. Date shown on the results<input id="ocr-date" type="date" required></label><label class="ocr-file-label">3. Add screenshots (up to 15)<input id="ocr-files" type="file" accept="image/png,image/jpeg,image/webp" multiple></label><label>Player name languages<select id="ocr-languages"><option value="auto">Auto: languages in UTW roster</option><option value="all">English + Korean + Chinese + Japanese</option><option value="eng">English only (faster)</option><option value="ko">English + Korean</option><option value="zh">English + Chinese (both scripts)</option><option value="ja">English + Japanese</option></select></label></div><p class="stat-muted">For a full VS or donation roster, select all 11 screenshots together. Keep the same report date for the batch. The site scans locally and never saves scores before you confirm. The green self-ranking footer is skipped automatically. Korean, Chinese and Japanese names are supported. Auto selects languages found in the roster. Choose All languages for new names not yet in the roster.</p><button type="button" id="ocr-begin" class="stat-button primary">Read my screenshots</button><div id="ocr-ds-csv-box" hidden class="stat-fields"><button type="button" id="ocr-ds-csv-read" class="stat-button">Open separate Team CSV uploader</button><label>Updating existing team screenshot results<select id="ocr-ds-update-mode"><option value="append">Add names / update scores</option><option value="replace">Replace entire team scoreboard</option></select></label></div><p id="ocr-progress" role="status" aria-live="polite"></p></div><div id="ocr-review" hidden><h3>4. Check the names and scores</h3><p class="stat-muted">Look at each screenshot and correct anything the scanner missed. Add missing people. Matching players with the same score appear once, labelled “Duplicate, counted once”. For VS uploads, unique roster-name matches at 90% or higher are pre-checked only when the score is readable. Review the auto-checked names and scores, and uncheck anything incorrect. Other rows need manual verification. Different scores for the same player are flagged and must be resolved before saving.</p><div id="ocr-images"></div><div id="ocr-ds-fields" hidden><div class="stat-fields"><label>DS MVP / 1st<select id="ocr-ds-first"></select></label><label>2nd<select id="ocr-ds-second"></select></label><label>3rd<select id="ocr-ds-third"></select></label><label>Team<select id="ocr-ds-podium-team"><option value="">Not specified</option><option value="a">Team A</option><option value="b">Team B</option></select></label><label>Opponent (optional)<input id="ocr-ds-opponent" maxlength="80" placeholder="Opponent alliance"></label></div><p class="stat-muted">Review the original screenshot and choose the correct podium order. Only the first image is saved as private match evidence.</p></div><p id="ocr-ready" role="status"></p><div class="ocr-actions"><button type="button" id="ocr-save" class="stat-button primary">Confirm and save results</button><button type="button" id="ocr-reset" class="stat-button">Start over</button></div></div><div id="ocr-success" class="ocr-success" hidden><strong id="ocr-success-message"></strong><button type="button" id="ocr-undo" class="stat-button">Undo this upload</button></div><details class="ocr-history" open><summary>Recent screenshot uploads and Undo</summary><p class="stat-muted">You can undo a mistaken upload even after refreshing this page. The owner audit log keeps a recoverable record.</p><div id="ocr-history-list"></div></details><datalist id="ocr-names"></datalist>';
 const type=$('ocr-type'),date=$('ocr-date'),files=$('ocr-files'),languages=$('ocr-languages'),go=$('ocr-begin'),progress=$('ocr-progress'),
  review=$('ocr-review'),imageRoot=$('ocr-images'),dsFields=$('ocr-ds-fields'),ready=$('ocr-ready'),
  save=$('ocr-save'),reset=$('ocr-reset'),success=$('ocr-success'),successMessage=$('ocr-success-message'),undo=$('ocr-undo');
 date.value=today();
 const updateRoster=()=>{
  const list=$('ocr-names');list.replaceChildren();
  for(const m of getMembers())list.append(new Option(m.display_name));
 };
 const clear=()=>{
  images.forEach(x=>URL.revokeObjectURL(x.url));
  images=[];files.value='';busy=false;go.disabled=false;save.disabled=false;
  review.hidden=true;success.hidden=true;imageRoot.replaceChildren();progress.textContent='';
 };
 reset.onclick=clear;
 type.addEventListener('change',()=>{
  if(!review.hidden)clear();files.multiple=type.value!=='ds';
  const ds=/^ds(?:_team_[ab])?$/.test(type.value);
  $('ocr-ds-csv-box').hidden=!/^ds_team_[ab]$/.test(type.value);
  if(ds){date.min='2025-01-03';date.step='7';date.max=latestDsFriday(today());if(!isDsFriday(date.value)||date.value>today())date.value=latestDsFriday(today())}
  else{date.removeAttribute('min');date.removeAttribute('step');date.removeAttribute('max')}
 });
 files.addEventListener('change',()=>{if(files.files.length)hint(progress,files.files.length+' screenshot'+(files.files.length===1?'':'s')+' selected. Click “Read my screenshots”.')});
 async function history(){
  if(historyBusy)return;historyBusy=true;
  const holder=$('ocr-history-list');holder.replaceChildren(node('p','Loading saved uploads…','stat-muted'));
  try{
   const response=await fetch('/api/r4-stats?scan_recent=1',{credentials:'same-origin',cache:'no-store'});
   const payload=await response.json();if(!response.ok)throw Error(payload.error||'Could not load uploads');
   holder.replaceChildren();
   const all=[
    ...(payload.imports||[]).map(x=>({kind:'import',id:x.id,date:x.period,text:x.metric.replaceAll('_',' ')+' · '+x.row_count+' names',file:x.filename,at:x.created_at})),
    ...(payload.ds||[]).map(x=>({kind:'ds',id:x.id,date:x.event_date,text:'Desert Storm podium',file:'Screenshot evidence',at:x.created_at}))
   ].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30);
   if(!all.length)holder.append(node('p','No screenshot uploads saved yet.','stat-muted'));
   for(const entry of all){
    const row=node('div',null,'ocr-history-row'),info=node('div');
    info.append(node('strong',entry.date+' · '+entry.text),node('small',entry.file,'stat-muted'));
    const button=node('button','Undo','stat-button');button.type='button';
    button.onclick=()=>removeSaved(entry,button);row.append(info,button);holder.append(row);
   }
  }catch(e){holder.replaceChildren(node('p',e.message,'stat-flag blocked'))}
  finally{historyBusy=false}
 }
 async function removeSaved(entry,button){
  if(!confirm('Undo '+entry.text+' from '+entry.date+'? Saved scores / DS results will be removed. The owner audit log retains recovery information.'))return;
  button.disabled=true;
  try{
   await submit({action:entry.kind==='import'?'delete_import':'delete_ds',id:entry.id});
   if(lastSaved?.id===entry.id){lastSaved=null;success.hidden=true}
   await reload();await history();hint(progress,'Upload undone. You may correct and upload again.');
  }catch(e){hint(progress,'Could not undo: '+e.message,true);button.disabled=false}
 }
 undo.onclick=()=>{
  if(lastSaved)removeSaved(lastSaved,undo);
 };
 function dsSelectors(){
  const roster=getMembers();
  for(const id of ['ocr-ds-first','ocr-ds-second','ocr-ds-third']){
   const old=$(id).value;$(id).replaceChildren(...selectMembers(roster).options);
   $(id).value=old;
  }
  // OCR suggests first three names only when a complete roster name appears in a screenshot.
  const raw=images.map(x=>x.ocrText).join(' ').toLowerCase();
  const matches=roster.filter(m=>raw.includes(m.display_name.toLowerCase()))
   .sort((a,b)=>raw.indexOf(a.display_name.toLowerCase())-raw.indexOf(b.display_name.toLowerCase()));
  ['ocr-ds-first','ocr-ds-second','ocr-ds-third'].forEach((id,i)=>{if(matches[i])$(id).value=matches[i].id});
 }
 function render(){
  const roster=getMembers(),aliases=getAliases();
  imageRoot.replaceChildren();updateRoster();
  const isDs=type.value==='ds';dsFields.hidden=!isDs;
  const grouped=isDs?null:groupScreenshotRows(images,roster,aliases);
  for(const [imageIndex,image] of images.entries()){
   const card=node('article',null,'ocr-image-card');
   const head=node('div',null,'ocr-image-head'),left=node('div');
   const total=image.rows.filter(r=>!r.deleted&&!r.pinned).length;
   const duplicates=grouped?.overlapsByImage[imageIndex].length||0;
   left.append(node('strong',image.file.name),node('small',total+' captured rows · '+(grouped?grouped.byImage[imageIndex].length+' to review · '+duplicates+' overlap'+(duplicates===1?'':'s')+' skipped':'DS podium review')+' · '+image.unread.length+' uncertain OCR lines','stat-muted'));
   const view=node('a','View screenshot');view.href=image.url;view.target='_blank';view.rel='noopener noreferrer';view.className='stat-button';
   head.append(left,view);card.append(head);
   const layout=node('div',null,'ocr-image-layout'),preview=document.createElement('img');
   preview.src=image.url;preview.alt='Uploaded results screenshot '+image.file.name;preview.className='ocr-thumb';preview.loading='lazy';layout.append(preview);
   const content=node('div',null,'ocr-image-contents');
   if(!isDs){
    const list=node('div',null,'ocr-member-list');
    grouped.byImage[imageIndex].forEach(group=>list.append(makeRowCard({image:group.image,row:group.row,index:group.index,group,roster,aliases,redraw:render,updateStatus:renderStatus,dsTeam:type.value.startsWith('ds_team_')})));
    content.append(list);
    if(duplicates)content.append(node('p',duplicates+' overlapping row'+(duplicates===1?'':'s')+' already shown above or in another screenshot. No extra verification needed.','ocr-overlap-note'));
    if(image.diagnostics)content.prepend(node('p',image.diagnostics,'ocr-diagnostic'));
    if(image.qualityMessage)content.prepend(node('p',image.qualityMessage,image.quality<.5?'ocr-quality-warning':'ocr-quality-note'));
    const add=node('button','+ Add missing member','stat-button');add.type='button';
    add.onclick=()=>{image.rows.push({name:'',points:'',confirmed:false,deleted:false,ocrGuess:''});render()};
    content.append(add);
   }else{
    content.append(node('p','The OCR text is shown below. Confirm the podium names and order in Step 4.','stat-muted'));
   }
   const note=node('details',null,'ocr-raw'),summary=node('summary','Review OCR text / fix missed lines'),raw=document.createElement('textarea');
   raw.rows=5;raw.value=image.ocrText;raw.setAttribute('aria-label','Editable OCR text for '+image.file.name);
   const parse=node('button','Try parsing corrected text','stat-button');parse.type='button';
   parse.onclick=()=>{
    if(image.layout==='last-war-ranked-columns'&&!confirm('Replace the column-matched rows with manually parsed OCR text? Only use this if you have entered each name and score together.'))return;
    image.ocrText=raw.value;const parsed=parseRankLines(raw.value);
    if(!isDs){image.rows=parsed.rows.map(row=>prepareRow(row,roster,aliases));image.unread=parsed.unread}
    render();
   };
   note.append(summary,raw,parse);content.append(note);
   layout.append(content);card.append(layout);imageRoot.append(card);
  }
  if(isDs)dsSelectors();
  renderStatus();
 }
 function renderStatus(){
  const isDs=type.value==='ds';
  const grouped=isDs?null:groupScreenshotRows(images,getMembers(),getAliases());
  const groups=grouped?.groups||[],verified=groups.filter(g=>g.row.confirmed).length,
    autoChecked=groups.filter(g=>g.row.confirmed&&g.row.autoMatched).length;
  const conflicts=grouped?.conflicts||[],tooMany=type.value.startsWith('ds_team_')&&groups.length>DS_TEAM_MAX;
  ready.classList.toggle('error',conflicts.length>0||tooMany);
  ready.textContent=isDs?images.length+' DS screenshot loaded · select the correct podium players':
   verified+'/'+groups.length+' unique entries checked ('+autoChecked+' automatic) · '+grouped.duplicateCount+' duplicate row'+(grouped.duplicateCount===1?'':'s')+' counted once'+
   (conflicts.length?' · '+conflicts.length+' score conflict'+(conflicts.length===1?'':'s')+' to resolve before saving':'')+(tooMany?' · Maximum 30 players per team. Remove extra entries.':'');
  save.disabled=busy||!images.length||tooMany||(!isDs&&(!groups.length||verified!==groups.length||conflicts.length>0));
 }
 function prepareRow(row,roster,aliases){
  if(type.value.startsWith('ds_team_')){
   const found=resolvePollOcrName(row.name,roster,aliases);
   const member=found.member_id?roster.find(m=>m.id===found.member_id):null;
   return {...row,ocrGuess:row.name,name:member?.display_name||found.name,
    confirmed:false,autoMatched:false,deleted:false};
  }
  const m=matchRoster(row.name,roster,aliases);
  const prepared={...row,ocrGuess:row.name,name:m.type==='exact'?m.name:row.name,confirmed:false,deleted:false};
  return ['vs_daily','vs_weekly'].includes(type.value)?autoVerifyRosterRow(prepared,roster,aliases):prepared;
 }
 $('ocr-ds-csv-read').onclick=()=>{
  if(!/^ds_team_[ab]$/.test(type.value)){hint(progress,'Select DS Team A or B first.',true);return}
  const team=type.value.endsWith('_a')?'a':'b';
  document.dispatchEvent(new CustomEvent('utw:open-ds-csv',{detail:{team,date:isDsFriday(date.value)?date.value:latestDsFriday(today())}}));
 };
 go.onclick=async()=>{
  if(busy)return;const selected=[...files.files];
  if(!selected.length){hint(progress,'Choose screenshot images first.',true);return}
  if((type.value==='ds'||type.value.startsWith('ds_team_'))&&(!isDsFriday(date.value)||date.value>today())){hint(progress,'Choose a Friday DS match date, no later than today.',true);return}
  if(!date.value||!validTarget(type.value==='ds'||type.value.startsWith('ds_team_')?'vs_daily':type.value,type.value==='ds'||type.value.startsWith('ds_team_')?date.value:type.value==='vs_daily'?date.value:weekStart(date.value))){
   hint(progress,'Select a valid reporting date.',true);return;
  }
  if(selected.length>15){hint(progress,'Choose at most 15 images at once. Eleven works well.',true);return}
  if(type.value==='ds'&&selected.length!==1){hint(progress,'For Desert Storm, choose the single results screenshot showing the podium.',true);return}
  if(selected.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>16*1024*1024)){
   hint(progress,'Choose JPG, PNG or WebP images smaller than 16 MB each.',true);return;
  }
  busy=true;go.disabled=true;success.hidden=true;review.hidden=true;
  images.forEach(x=>URL.revokeObjectURL(x.url));images=[];
  let worker=null;
  try{
   const langs=languagesForOcr(languages.value,getMembers(),getAliases());
   hint(progress,'Loading language packs: '+describeLanguagePacks(langs)+'. First use may take longer on mobile…');
   const engine=await loadOcr();
   worker=await engine.createWorker(langs,1);
   for(let i=0;i<selected.length;i++){
    const file=selected[i];hint(progress,'Reading screenshot '+(i+1)+' of '+selected.length+': '+file.name);
    const roster=getMembers(),aliases=getAliases();
    let parsed;
    if(type.value==='ds'){
     const result=await worker.recognize(file);
     const source=result.data.text||'';
     const detected=parseRankLines(source);
     parsed={rows:detected.rows.map(r=>prepareRow(r,roster,aliases)),ocrText:source,unread:detected.unread,diagnostics:'DS screenshot: confirm the podium manually.'};
    }else{
     parsed=await scanRankingScreenshot(worker,file,roster,aliases,phase=>
      hint(progress,'Screenshot '+(i+1)+' of '+selected.length+': '+phase+'…'));
     if(!parsed.rows.length){
      // This layout is not recognized. Do not invent rows or silently save garbage.
      parsed.diagnostics='No ranking rows were recognized. Add rows manually or use a clearer screenshot.';
      parsed.rows=[{name:'',points:'',ocrGuess:'',confirmed:false,deleted:false}];
     }
    }
    if(type.value!=='ds')parsed.rows=parsed.rows.filter(row=>!row.pinned).map(row=>
      ['vs_daily','vs_weekly'].includes(type.value)?autoVerifyRosterRow(row,roster,aliases):{...row,confirmed:false,autoMatched:false});
    images.push({file,url:URL.createObjectURL(file),...parsed});
   }
   review.hidden=false;hint(progress,'Multilingual OCR finished. Check the results in Step 4. Nothing has been saved yet.');
   render();
  }catch(e){
   hint(progress,'Could not read screenshots: '+e.message+'. Try a narrower language setting to reduce memory use, or use CSV upload.',true);
   if(images.length){review.hidden=false;render()}
  }finally{try{await worker?.terminate()}catch{}busy=false;go.disabled=false;renderStatus()}
 };
 save.onclick=async()=>{
  const grouped=type.value==='ds'?null:groupScreenshotRows(images,getMembers(),getAliases());
  if(busy||!images.length||(grouped&&(!grouped.groups.length||grouped.conflicts.length||grouped.groups.some(group=>!group.row.confirmed))))return;
  const metric=type.value,period=metric==='ds'||metric.startsWith('ds_team_')||metric==='vs_daily'?date.value:weekStart(date.value);
  let payload;
  try{
   if((metric==='ds'||metric.startsWith('ds_team_'))&&(!isDsFriday(period)||period>today()))throw Error('DS results must use a Friday match date.');
   if(metric.startsWith('ds_team_')&&grouped.groups.length>DS_TEAM_MAX)throw Error('Maximum 30 players per DS team.');
   if(metric==='ds'){
    const ids=['ocr-ds-first','ocr-ds-second','ocr-ds-third'].map(id=>$(id).value||null);
    if(!ids[0]||new Set(ids.filter(Boolean)).size!==ids.filter(Boolean).length)throw Error('Choose a valid, different MVP, second and third place.');
    payload={ids};
   }else payload={rows:validateConfirmedRows([{rows:grouped.groups.map(group=>group.row)}])};
  }catch(e){hint(ready,e.message,true);return}
  if(metric!=='ds'){
   const rosterCount=getMembers().length;
   if(!metric.startsWith('ds_team_')&&images.length>=6&&payload.rows.length<Math.min(65,Math.ceil(rosterCount*.65))){
    if(!confirm('Only '+payload.rows.length+' unique members were found across '+images.length+' screenshots. A full UTW roster normally has many more. Are you sure none were missed?'))return;
   }
  }
  if(!confirm('Save '+(metric==='ds'?'the verified DS podium':payload.rows.length+' reviewed member scores')+' for '+date.value+'? '+(metric.startsWith('ds_team_')?'This updates only the selected DS team.':'This will update the selected season.')))return;
  busy=true;save.disabled=true;reset.disabled=true;
  try{
   let res;
   if(metric.startsWith('ds_team_')){
     const team=metric.endsWith('_a')?'a':'b';
     const fresh=payload.rows.filter(r=>matchRoster(r.name,getMembers(),getAliases()).type!=='exact');
     if(fresh.length){
      if(!confirm('Add these verified new players to the shared UTW roster? Check for nicknames before confirming: '+fresh.map(r=>r.name).join(', ')))throw Error('Match existing names or confirm new members before saving.');
      await submit({action:'create_members',members:fresh.map(r=>({name:r.name,aliases:[]}))});
      await reload();
     }

     const check=await fetch('/api/r4-stats?ds_teams=1&season='+encodeURIComponent(getSeason())+'&date='+encodeURIComponent(period),{credentials:'same-origin',cache:'no-store'});
     const prior=await check.json();
     if(!check.ok)throw Error(prior.error||'Could not check existing DS Team results');
     const record=(prior.teams||[]).find(x=>x.team===team);
     res=await submit({action:'ds_team',season_id:getSeason(),event_date:period,team,mode:$('ocr-ds-update-mode').value,
      revision:record?.revision??0,rows:payload.rows});
    }else if(metric==='ds'){
    const form=new FormData();form.set('action','ds');form.set('season_id',getSeason());form.set('date',date.value);
    form.set('first',payload.ids[0]);form.set('second',payload.ids[1]||'');form.set('third',payload.ids[2]||'');
    form.set('team',$('ocr-ds-podium-team').value);form.set('opponent',$('ocr-ds-opponent').value.trim());form.set('notes','Screenshot scanner: manually reviewed podium');
    form.set('screenshot',await compressEvidence(images[0].file));
    res=await submit(form,true);
   }else{
    res=await submit({action:'import',season_id:getSeason(),metric,period,
     filename:'Screenshot_'+metric+'_'+period+'_'+Date.now()+'.csv',rows:payload.rows});
   }
   if(!res.id)throw Error('Saved, but server did not return an ID. Check saved results before retrying.');
   lastSaved={id:res.id,kind:metric.startsWith('ds_team_')?'ds_team':metric==='ds'?'ds':'import',date:period,text:metric.startsWith('ds_team_')?'DS Team '+(metric.endsWith('_a')?'A':'B')+' · '+payload.rows.length+' members':metric==='ds'?'DS podium':metric+' · '+payload.rows.length+' members'};
    undo.hidden=lastSaved.kind==='ds_team';
   successMessage.textContent='Saved! '+(metric.startsWith('ds_team_')?'DS Team '+(metric.endsWith('_a')?'A':'B')+' reviewed scoreboards':metric==='ds'?'Desert Storm podium':payload.rows.length+' verified scores')+' · '+period;
   success.hidden=false;review.hidden=true;hint(progress,'Saved and available in R4 stats. Use Undo if it was incorrect.');
   await reload();await history();
  }catch(e){hint(ready,'Save failed: '+e.message,true);save.disabled=false}
  finally{busy=false;reset.disabled=false;renderStatus()}
 };
 history();
}

