// Shared, optional support link; no external script or payment processing.
if (!document.getElementById('tiny-support-corner')) {
  const style=document.createElement('style');
  style.textContent=`
    #tiny-support-corner{position:fixed;right:calc(12px + env(safe-area-inset-right,0px));bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:40;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:72px;height:44px;border:1px solid #d5be90;border-radius:24px;background:#fff4d9;color:#315b41;box-shadow:0 2px 8px #102b2324;text-decoration:none;opacity:.86;transition:opacity .15s,box-shadow .15s;touch-action:manipulation}
    #tiny-support-corner svg{display:block;width:56px;height:34px;flex:none}
    #tiny-support-corner:hover,#tiny-support-corner:focus-visible{opacity:1;box-shadow:0 3px 12px #102b2340}
    #tiny-support-corner:focus-visible{outline:3px solid #b68b3c;outline-offset:3px}
    #tiny-support-corner[hidden],body:has(dialog[open]) #tiny-support-corner{display:none!important}
    @media(max-width:520px){#tiny-support-corner{right:calc(8px + env(safe-area-inset-right,0px));bottom:calc(8px + env(safe-area-inset-bottom,0px));width:65px}}
    @media(prefers-reduced-motion:reduce){#tiny-support-corner{transition:none}}
  `;
  document.head.append(style);
  const link=document.createElement('a');
  link.id='tiny-support-corner';
  link.href='/support.html';
  link.setAttribute('aria-label','Support Tiny: coffee and dino nuggies');
  link.title='Support Tiny ♡';
  link.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 38" aria-hidden="true" focusable="false"><g stroke-linejoin="round" stroke-linecap="round"><path d="M9 8c-3-4 3-5 1-8M17 8c-3-4 3-5 1-8" fill="none" stroke="#aa8050" stroke-width="1.5" transform="translate(0 3)"/><path d="M5 14h24v10c0 6-5 9-12 9S5 30 5 24z" fill="#e4b5aa" stroke="#806145" stroke-width="1.5"/><path d="M29 16h3c7 0 6 10-3 10" fill="none" stroke="#806145" stroke-width="2"/><ellipse cx="17" cy="14" rx="12" ry="3.7" fill="#86603e" stroke="#806145" stroke-width="1.4"/><path d="M11 23c0-3 4-3 6 0 2-3 6-3 6 0 0 3-6 6-6 6s-6-3-6-6" fill="#fff1db"/><path d="M38 24c-3-1-5-4-5-7 5 2 7 4 10 2l2-6 4-3 1-5 7 1c5 0 7 5 4 8l-7 2 2 6 2 7-6 2-4-4-3 4-6-1 2-7z" fill="#d49a46" stroke="#90612c" stroke-width="1.5"/><path d="M44 22l5 1m3-12h.1m-8 14h.1m10-5h.1m-5-3h.1m7-6h.1m-17 8h.1" fill="none" stroke="#a56a2c" stroke-width="1.8"/></g></svg>';
  document.body.append(link);
  function syncFullscreen(){link.hidden=Boolean(document.fullscreenElement||document.webkitFullscreenElement);}
  document.addEventListener('fullscreenchange',syncFullscreen);
  document.addEventListener('webkitfullscreenchange',syncFullscreen);
  syncFullscreen();
}
