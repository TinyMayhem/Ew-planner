// Shared R4 navigation. Only mounted in the private R4 page shells.
const main=document.querySelector('main'),hive=document.getElementById('hive-app');
if((main&&!main.hasAttribute('data-r4-no-jump')&&!main.querySelector('.r4-login'))||hive){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const css=el('style');css.textContent=`
 .r4-jump{box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:9px 12px;margin:0 0 12px;border:1px solid #cfc09e;border-radius:12px;background:#fffaf0;color:#244c37;min-width:0;max-width:100%;font:inherit}
 .r4-jump[hidden]{display:none!important}
 .r4-jump strong{font-size:12px;white-space:nowrap;flex:none}
 .r4-jump-strip{display:flex;flex:1;min-width:0;gap:6px;overflow-x:auto;overflow-y:hidden;white-space:nowrap;scrollbar-width:thin;padding:3px 1px 6px}
 .r4-jump-chip{flex:0 0 auto;white-space:nowrap;min-height:34px;border:1px solid #cfc09e;border-radius:999px;background:#fffdf6;color:#244c37;padding:6px 12px;font:inherit;font-size:12px;font-weight:650;cursor:pointer}
 .r4-jump-chip:hover{background:#e1ebda}
 .r4-jump.hive-jump .r4-jump-chip{background:#08251d;color:#fff4dc;border-color:#60816b}
 .r4-jump-top{position:fixed;bottom:calc(14px + env(safe-area-inset-bottom,0px));left:calc(12px + env(safe-area-inset-left,0px));z-index:41;display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:9px 13px;border:1px solid #b7c5ac;border-radius:24px;background:#245b40;color:#fff9df;font:inherit;font-size:12px;font-weight:750;box-shadow:0 2px 8px #102b2330;cursor:pointer}
 .r4-jump-top[hidden],body:has(dialog[open]) .r4-jump-top{display:none!important}
 .r4-jump-top:focus-visible,.r4-jump-chip:focus-visible{outline:2px solid #b68b3c;outline-offset:2px}
 .r4-jump-target{scroll-margin-top:100px}
 #hive-app+.r4-jump,.r4-jump.hive-jump{margin:10px 14px;background:#12372a;color:#fff4dc;border-color:#39614a}
 #ds-no-shows .ds-noshow-confirm{display:flex;align-items:center;gap:8px;font-size:13px;margin:12px 0;color:inherit}
 #ds-no-shows input[type=checkbox]{width:auto;min-height:0;flex:none}
 .ds-noshow-history{margin-top:15px}.ds-noshow-history>summary{cursor:pointer;font-weight:750;margin-bottom:10px}
 .ds-noshow-row{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:12px 0;border-bottom:1px solid #d8c6a5}.ds-noshow-row p{margin:4px 0;overflow-wrap:anywhere}.ds-noshow-row>div:first-child{min-width:0}.ds-noshow-actions{display:flex;gap:6px;flex-wrap:wrap}
 @media(max-width:480px){.r4-jump{gap:7px;padding:8px}.ds-noshow-row{flex-wrap:wrap}}
 `;document.head.append(css);
 const nav=el('nav',null,'r4-jump'+(hive?' hive-jump':''));nav.setAttribute('aria-label','Quick jump to section');nav.id='r4-quick-jump';
 const label=el('strong','Jump to');const strip=el('div',null,'r4-jump-strip');nav.append(label,strip);
 const back=el('button','↑ Top','r4-jump-top');back.type='button';back.setAttribute('aria-label','Back to top');back.hidden=true;document.body.append(back);
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 function mounted(){
  if(main){if(!nav.isConnected){const tabs=main.querySelector('.stat-tabs');if(tabs)tabs.after(nav);else main.prepend(nav);}return true}
  const bar=hive.querySelector('.topbar');
  if(bar){if(!nav.isConnected)bar.after(nav);return true}
  return false;
 }
 function hidden(node,ignore=null){
  for(let n=node;n&&n!==document.body;n=n.parentElement){
   if(n===ignore)continue;
   if(n.hidden||n.style.display==='none'||n.matches('details:not([open]) > :not(summary)'))return true;
  }return false;
 }
 function title(node){return node.textContent.replace(/\s+/g,' ').trim().slice(0,88)}
 function refresh(){
  if(!mounted())return;
  const entries=[],seen=new Set();
  function add(name,node,activate=null){
   if(!name||!node||seen.has(node))return;seen.add(node);entries.push({name,node,activate});
  }
  const tabs=[...document.querySelectorAll('.stat-tabs [data-tab]')];
  const pane=tabs.length?[...main.querySelectorAll('.stat-tab')].find(n=>!n.hidden&&n.style.display!=='none'):null;
  const root=pane||main||hive;
  if(tabs.length&&!pane){nav.hidden=true;return}
  for(const h of root.querySelectorAll('h2,details.stat-card > summary')){
   const card=h.closest('article.stat-card,section.stat-card,details.stat-card,section.panel,.r4-card,.report,.details')||h;
   if(hidden(h,pane)||card.closest('#watch-rows,#poll-review-list,#audit-events,#ds-archive-list,#ds-team-boards'))continue;
   if(hive&&card.id==='selection')continue;
   add(card.dataset.jumpLabel||title(h),card);
  }
  if(hive){add('Map canvas',hive.querySelector('.map-card'));add('Selected item',hive.querySelector('#selection'))}
  const week=document.getElementById('week-select'),roles=document.getElementById('r4-roles-panel'),header=document.getElementById('r4-week-header');
  if(week&&roles&&header){
   add('R4 Department Roles',roles,()=>{week.value='roles';week.dispatchEvent(new Event('change',{bubbles:true}))});
   add('Weekly checklist',header,()=>{if(week.value==='roles'){week.value='0';week.dispatchEvent(new Event('change',{bubbles:true}))}});
   add('Checklist actions',document.getElementById('r4-week-actions'),()=>{if(week.value==='roles'){week.value='0';week.dispatchEvent(new Event('change',{bubbles:true}))}});
  }
  if(!entries.length&&main)add('Page content',root);
  const old=strip.scrollLeft;
  strip.replaceChildren();
  for(const entry of entries){
   const button=el('button',entry.name,'r4-jump-chip');button.type='button';
   button.onclick=()=>{
    entry.activate?.();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
     const node=entry.node;if(!node.isConnected)return;
     if(node.tagName==='DETAILS')node.open=true;
     node.classList.add('r4-jump-target');node.scrollIntoView({block:'start',behavior:reduced()});
     if(!node.hasAttribute('tabindex'))node.tabIndex=-1;node.focus({preventScroll:true});
    }));
   };
   strip.append(button);
  }
  strip.scrollLeft=old;nav.hidden=!entries.length;
 }
 const tabRoot=main?.querySelector('.stat-tabs');
 if(tabRoot){tabRoot.addEventListener('click',()=>requestAnimationFrame(refresh));const observer=new MutationObserver(()=>refresh());for(const pane of main.querySelectorAll('.stat-tab'))observer.observe(pane,{attributes:true,attributeFilter:['hidden']});}
 const syncTop=()=>{back.hidden=window.scrollY<200&&(!hive||!(hive.querySelector('.sidebar')?.scrollTop>100))};
 window.addEventListener('scroll',syncTop,{passive:true});
 if(hive)hive.addEventListener('scroll',syncTop,{capture:true,passive:true});
 back.onclick=()=>{hive?.querySelector('.sidebar')?.scrollTo({top:0,behavior:reduced()});window.scrollTo({top:0,behavior:reduced()});};
 refresh();syncTop();
 let scheduled=false;
 const scheduleRefresh=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;refresh()})};
 const observer=new MutationObserver(records=>{
  if(!nav.isConnected){if(mounted())scheduleRefresh();return}
  for(const r of records){
   if(nav.contains(r.target))continue;
   if(r.target.closest?.('#watch-rows,#poll-review-list,#audit-events,#ds-archive-list,#ds-team-boards'))continue;
   if(r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('h2,article.stat-card,details.stat-card,section.panel')||n.querySelector?.('h2,details.stat-card > summary')))){scheduleRefresh();break}
  }
 });
 observer.observe(main||hive,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
}
