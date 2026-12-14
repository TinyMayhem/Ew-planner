import {statsViews,pollViews,reportViews,nicknameViews,statsTabForFocus,toolsFor,defaultFocus} from './r4-workspace-nav-model.mjs';
const main=document.querySelector('main');
if(main&&!main.querySelector('.r4-login')&&!document.getElementById('r4-workspace-nav')){
 const path=location.pathname,q=()=>new URLSearchParams(location.search),alliance=main.dataset.r4Alliance==='von'?'von':'utw';
 const stats=main.matches('.stats-main:not(.reports-main)'),polls=main.matches('.poll-main'),reports=main.matches('.reports-main'),nicknames=main.matches('.nickname-main');
 const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
 const by=id=>document.getElementById(id);
 const card=n=>n?.closest('.stat-card')||null;
 const root=el('div','r4-workspace-layout'),aside=el('aside','r4-workspace-sidebar'),mobile=el('div','r4-workspace-mobile'),nav=el('nav','r4-workspace-menu'),select=el('select','r4-workspace-select');
 aside.id='r4-workspace-nav';nav.setAttribute('aria-label','R4 workspace navigation');select.setAttribute('aria-label','Choose R4 tool or section');
 const label=el('label','r4-workspace-label','Go to');label.append(select);mobile.append(label);aside.append(nav,mobile);
 const parent=main.parentNode;parent.insertBefore(root,main);root.append(aside,main);
 document.body.classList.add('r4-workspace-active');
 const style=el('style');style.textContent='[data-r4-view-hidden]{display:none!important}body.r4-workspace-active .r4-jump,body.r4-workspace-active .r4-jump-top,body.r4-workspace-active .stat-tabs{display:none!important}body.r4-workspace-active .hero.stat-hero{padding:12px 0!important}body.r4-workspace-active .hero.stat-hero .container{min-height:0!important;padding:10px 0!important;display:block}body.r4-workspace-active .hero.stat-hero h1{font-size:clamp(24px,4vw,36px)!important;margin:0!important}body.r4-workspace-active .hero.stat-hero p{display:none}body.r4-workspace-active .stat-toolbar-right>a{display:none}body.r4-workspace-active .stat-two:has(>[data-r4-view-hidden]):not(:has(>.stat-card:not([data-r4-view-hidden]))){display:none}body.r4-workspace-active .stat-two:has(>[data-r4-view-hidden]){grid-template-columns:minmax(0,1fr)}.r4-workspace-layout{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;width:min(1460px,calc(100% - 32px));margin:0 auto;align-items:start}.r4-workspace-layout>main.container{width:100%;max-width:none;min-width:0;margin:0!important}.r4-workspace-sidebar{position:sticky;top:12px;min-width:0;max-height:calc(100dvh - 24px);overflow:auto;padding:12px 8px;background:#fffaf1;border:1px solid #dac89c;border-radius:12px;color:#234b36;align-self:start;margin-top:14px;scrollbar-width:thin}.r4-workspace-menu{display:grid;gap:4px}.r4-workspace-group{display:grid;gap:2px}.r4-workspace-group>strong{font-size:11px;letter-spacing:.035em;text-transform:uppercase;padding:9px 8px 4px;color:#607366}.r4-workspace-menu a{display:block;padding:8px;border-radius:7px;text-decoration:none;color:#234b36;line-height:1.3;font-size:13px;overflow-wrap:anywhere}.r4-workspace-menu a:hover{background:#e5eddf}.r4-workspace-menu a[aria-current="page"]{background:#315f49;color:#fff;font-weight:700}.r4-workspace-menu .r4-workspace-current{border-bottom:1px solid #dac89c;padding-bottom:8px;margin-bottom:5px}.r4-workspace-mobile{display:none}.r4-workspace-empty{padding:12px;background:#fffaf1;border:1px solid #dac89c;border-radius:9px;color:#52665a;font-size:13px}.r4-workspace-layout .r4-checklist-page .r4-layout{grid-template-columns:minmax(0,1fr)}.r4-workspace-layout .r4-checklist-page .r4-side{padding:12px}.r4-workspace-layout .r4-checklist-page .r4-side .r4-buttons{margin-top:8px}.r4-workspace-filter{margin:0 0 10px}.r4-workspace-filter>summary{cursor:pointer;font-size:13px;font-weight:700;color:#315f49;padding:10px 12px;border:1px solid #dac89c;background:#fffaf1;border-radius:8px}.r4-workspace-filter[open]>summary{margin-bottom:6px}.r4-workspace-filter>.stat-toolbar{margin-top:0}.r4-poll-create-details{margin-top:10px}.r4-poll-create-details>summary{cursor:pointer;font-size:13px;font-weight:700;color:#315f49;padding:10px 0}.r4-workspace-layout .r4-checklist-page .r4-side>p.r4-mute:has(strong){display:none}.r4-workspace-layout .r4-checklist-page .r4-side .r4-note{margin-top:10px}.r4-workspace-layout .r4-workspace-top .r4-hq-back{display:none}@media(max-width:850px){.r4-workspace-layout{display:block;width:calc(100% - 20px)}.r4-workspace-sidebar{top:0;z-index:35;max-height:none;overflow:visible;margin:0 -10px 10px;padding:7px 10px;border-radius:0;border-width:0 0 1px;box-shadow:0 2px 8px #102b2319}.r4-workspace-menu{display:none}.r4-workspace-mobile{display:block}.r4-workspace-label{display:flex;gap:8px;align-items:center;font-size:12px;font-weight:700;white-space:nowrap}.r4-workspace-select{width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid #cbbd9a;border-radius:8px;background:#fffdf7;color:#234b36;font:inherit;font-size:14px}.r4-workspace-layout>main.container{padding-top:4px!important}body.r4-workspace-active .hero.stat-hero{padding:0!important}body.r4-workspace-active .hero.stat-hero .container{padding:6px 0!important}body.r4-workspace-active .hero.stat-hero .eyebrow{display:none}body.r4-workspace-active .hero.stat-hero h1{font-size:22px!important}body.r4-workspace-active header .container{min-height:0;padding:8px 0;display:flex;flex-direction:row;align-items:center}body.r4-workspace-active header nav{display:none}body.r4-workspace-active header .brand small{display:none}}';
 document.head.append(style);
 let tab='',focus='',applying=false,empty=null;
 const filterBar=main.querySelector(':scope > .stat-toolbar');
 if(filterBar){
  const disclosure=el('details','r4-workspace-filter');disclosure.append(el('summary','','Filters & actions'));filterBar.before(disclosure);disclosure.append(filterBar);
  const mq=window.matchMedia('(max-width:850px)');const sync=()=>{disclosure.open=!mq.matches};sync();mq.addEventListener('change',sync);
 }
 const ownerAudit=path==='/r4-audit'||!!main.querySelector('a[href="/r4-audit"]');
 const heading=document.querySelector('.stat-hero h1');
 const tabNames={overview:'Alliance Performance',duel:'Alliance Duel',members:'Member Directory',thp:'THP Tracker',ds:'Desert Storm',trains:'Train Desk',vsarchive:'VS Results Archive',scanner:'Screenshot Scanner',uploads:'Data Imports'};
 const activeTab=()=>main.querySelector('.stat-tab:not([hidden])')?.id.slice(4)||'overview';
 const views=()=>stats?statsViews[tab]||[]:polls?pollViews:reports?reportViews:nicknames?nicknameViews:[];
 const hrefFor=f=>{const u=new URL(location.href);u.hash='';if(stats)u.searchParams.set('tab',tab);if(f)u.searchParams.set('focus',f);else u.searchParams.delete('focus');return u.pathname+u.search};
 const hide=(n,yes)=>{if(n)n.toggleAttribute('data-r4-view-hidden',yes)};
 const clear=()=>{for(const n of main.querySelectorAll('[data-r4-view-hidden]'))n.removeAttribute('data-r4-view-hidden');empty?.remove();empty=null;};
 function showOnly(cards,selected){for(const n of cards)hide(n,!selected.includes(n))}
 function showCardDetails(n){if(n?.tagName==='DETAILS')n.open=true}
 function apply(){
  clear();
  const choices=views(),entry=choices.find(v=>v[0]===focus);if(!entry)return;
  const target=card(by(entry[2]));
  if(stats){
   const pane=by('tab-'+tab);if(!pane)return;
   // Preserve the original tab DOM and data; hide only sibling working cards.
   const cards=[...pane.querySelectorAll('.stat-card')].filter(n=>!n.parentElement.closest('.stat-card'));
   let selected=target?[target]:[];
   if(tab==='vsarchive')selected=cards;
   if(tab==='trains'){
    const desk=by('double-train-desk');
    if(['train-rotation','train-public'].includes(focus)){
     selected=[desk];const wanted=by(entry[2])?.closest('section.panel');
     for(const section of desk.querySelectorAll(':scope > section.panel'))hide(section,section!==wanted);
    }else if(focus==='train-assign'){
     selected=[desk];for(const id of ['double-week','double-public'])hide(by(id)?.closest('section.panel'),true);
    }
   }
   if(selected.length){showOnly(cards,selected);for(const n of selected)showCardDetails(n)}
  }else if(polls){
   const workspace=by('poll-workspace'),report=by('poll-report-section'),cards=[...workspace.querySelectorAll(':scope > .stat-card')];
   hide(report,focus!=='poll-reports');hide(workspace,focus==='poll-reports');
   if(focus!=='poll-reports'&&target)showOnly(cards,[target]);
   if(focus==='poll-reports')hide(main.querySelector(':scope > section.stat-card:not(#poll-report-section)'),true);
   if(focus!=='poll-reports'&&workspace.hidden){empty=el('p','r4-workspace-empty','Open or create a poll above to use this section.');workspace.before(empty);}
  }else if(reports){
   hide(by('member-watchlist'),focus!=='watchlist');hide(by('poll-participation'),focus!=='participation');
   hide(by('report-results'),focus!=='performance');hide(main.querySelector('.report-filter-panel'),focus!=='performance');hide(by('report-message'),focus!=='performance');
  }else if(nicknames&&target){
   const cards=[...main.querySelectorAll(':scope > .stat-card')];const selected=focus==='nickname-edit'?[target,...cards.filter(n=>n.querySelector('h2')?.textContent.startsWith('2.'))]:[target];showOnly(cards,selected);showCardDetails(target);
  }
 }
 function group(title,items,current=false){
  if(!items.length)return;
  const box=el('div','r4-workspace-group'+(current?' r4-workspace-current':''));box.append(el('strong','',title));
  const opts=el('optgroup');opts.label=title;
  for(const [name,url,active] of items){const a=el('a','',name);a.href=url;if(active)a.setAttribute('aria-current','page');a.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;if(local(url)){e.preventDefault();go(url)}});box.append(a);const o=new Option(name,url,false,!!active);opts.append(o)}
  nav.append(box);select.append(opts);
 }
 function local(url){const u=new URL(url,location.origin);return u.pathname===path&&((stats&&u.searchParams.has('tab'))||(polls||reports||nicknames)&&u.searchParams.has('focus'))}
 function render(){
  if(stats&&heading)heading.textContent=tabNames[tab]||'Member Stats';
  nav.replaceChildren();select.replaceChildren(new Option('Choose a page…','',true,true));select.options[0].disabled=true;
  group('This page',views().map(v=>[v[1],hrefFor(v[0]),v[0]===focus]),true);
  const sameTool=url=>{const u=new URL(url,location.origin),p=u.searchParams;if(u.pathname!==path)return false;if(stats)return p.get('tab')===tab;if(path==='/r4-planner'){const actual=q();return (p.get('section')||'home')===(actual.get('section')||'home')&&(p.get('duel')||'')===(actual.get('duel')||'')&&(p.get('view')||'')===(actual.get('view')||'')}return !p.has('focus')};
  for(const [title,items] of toolsFor(alliance))group(title,items.map(([name,url])=>[name,url,!focus&&sameTool(url)]));
  if(ownerAudit)group('Owner tools',[['Audit log','/r4-audit',path==='/r4-audit']]);
  if(!focus){const match=[...select.options].find(o=>o.value&&sameTool(o.value));if(match)select.value=match.value}
  else select.value=hrefFor(focus);
 }
 function choose(f,update=true){focus=defaultFocus(views(),f);apply();render();if(update&&(focus||stats))history.replaceState(history.state,'',hrefFor(focus))}
 function go(url){
  if(!url)return;
  if(!local(url)){location.assign(url);return}
  const u=new URL(url,location.origin),f=u.searchParams.get('focus'),t=u.searchParams.get('tab');
  applying=true;
  if(stats&&t&&t!==tab){tab=t;document.dispatchEvent(new CustomEvent('r4:select-tab',{detail:{tab:t}}));}
  history.pushState(history.state,'',u.pathname+u.search);choose(f,true);applying=false;
  window.scrollTo({top:root.offsetTop,behavior:'auto'});
 }
 select.onchange=()=>go(select.value);
 function fromLocation(){tab=stats?activeTab():'';const f=q().get('focus');const requested=stats&&(statsTabForFocus(f)||q().get('tab')||(q().get('thp')==='1'?'thp':null));if(requested&&Object.hasOwn(statsViews,requested)&&requested!==tab){tab=requested;applying=true;document.dispatchEvent(new CustomEvent('r4:select-tab',{detail:{tab}}));applying=false}
 const hash=location.hash,legacy=polls&&hash==='#reports'?'poll-reports':nicknames&&hash==='#archived-members'?'nickname-archive':nicknames&&hash==='#this-week'?'nickname-week':'';choose(legacy||f,false);}
 document.addEventListener('r4:tab',e=>{if(!stats||applying)return;const next=e.detail.tab,requested=q().get('focus');const same=tab===next;tab=next;choose(same&&statsTabForFocus(requested)===next?requested:'',true)});
 document.addEventListener('r4:focus',e=>{const requested=e.detail?.focus;if(views().some(v=>v[0]===requested))choose(requested,true)});
 document.addEventListener('utw-double-train-plan',()=>{if(stats&&tab==='trains')choose('train-assign',true)},true);
 window.addEventListener('popstate',()=>{if(stats){const t=q().get('tab');if(t&&t!==tab){applying=true;document.dispatchEvent(new CustomEvent('r4:select-tab',{detail:{tab:t}}));applying=false}}fromLocation()});
 if(polls){const observer=new MutationObserver(()=>{if(empty&&!by('poll-workspace').hidden){empty.remove();empty=null;}else if(!empty&&by('poll-workspace').hidden&&focus!=='poll-reports')apply()});observer.observe(by('poll-workspace'),{attributes:true,attributeFilter:['hidden']})}
 window.addEventListener('hashchange',fromLocation);
 fromLocation();
}
