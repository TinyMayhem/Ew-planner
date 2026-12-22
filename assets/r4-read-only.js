/* Interface convenience. API authorization is authoritative. */
(()=>{
 const realFetch=window.fetch.bind(window);
 window.fetch=(input,options)=>{
  const method=String(options?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  const url=new URL(input instanceof Request?input.url:String(input),location.href);
  if(url.origin===location.origin&&!['GET','HEAD','OPTIONS'].includes(method))
   return Promise.resolve(Response.json({error:'UTW view-only access. No changes were made.'},{status:403}));
  return realFetch(input,options);
 };
 const mutating=/\b(save|upload|delete|remove|archive|restore|merge|assign|record|finalize|approve|reject|redraw|spin|link|add|create|edit|replace|exclude|import|commit|undo|redo|reset shared|clear map|move|erase|place)\b/i;
 const explicit=/^(award|merge|reset-week|r4-import-old|import|double-rotation|double-recommend)$/i;
 const disable=el=>{if(el.classList.contains('utw-ro-disabled'))return;el.classList.add('utw-ro-disabled');el.setAttribute('aria-disabled','true');el.title='UTW view only';};
 const scan=()=>{
  document.querySelectorAll('button,input[type=file],input[type=checkbox],textarea,[contenteditable=true]').forEach(el=>{
   if(el.closest('.utw-view-only')||el.matches('[data-tab],[role=tab]')||el.closest('nav'))return;
   const label=(el.textContent||'').trim()+' '+(el.getAttribute('aria-label')||'')+' '+el.title;
   const readControl=/^\W*(refresh|view|open|download|export|copy|show|hide|search|filter|generate report|clear filters|clear player)\b/i.test(label);
   if(el.matches('input[type=file],input[type=checkbox],textarea,[contenteditable=true]')||explicit.test(el.id)||(!readControl&&mutating.test(label)))disable(el);
  });
 };
 const blocked=e=>{const el=e.target?.closest?.('.utw-ro-disabled');if(el){e.preventDefault();e.stopImmediatePropagation()}};
 document.addEventListener('click',blocked,true);
 document.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')blocked(e)},true);
 document.addEventListener('change',blocked,true);
 document.addEventListener('submit',e=>{
  const form=e.target;if((form.method||'').toLowerCase()==='post'&&form.querySelector('[name=action]')?.value!=='logout'){e.preventDefault();e.stopImmediatePropagation()}
 },true);
 document.addEventListener('DOMContentLoaded',()=>{
  scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
 });
})();
