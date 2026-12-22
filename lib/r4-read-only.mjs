// Presentation guard only. All writes remain independently restricted by the API.
export function readOnlyDocument(html){
 const banner='<aside class="utw-view-only" role="status"><strong>UTW · View only</strong><span>You can review records, but cannot save or change them.</span><a href="/r4-planner?alliance=utw">UTW overview</a><a href="/r4-planner?alliance=von">Switch to VON</a></aside>';
 const style='<style>.utw-view-only{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px 16px;background:#fff1bd;color:#443713;border-bottom:1px solid #c7a93c;font:14px system-ui;position:sticky;top:0;z-index:10000}.utw-view-only a{color:#443713;text-decoration:underline}.utw-view-only strong{font-weight:800}.utw-ro-disabled{opacity:.48;cursor:not-allowed!important;pointer-events:none!important}</style>';
 return html.replace('</head>',style+'<script src="/assets/r4-read-only.js?v=1"></script></head>').replace(/<body(?:\s[^>]*)?>/i,tag=>tag+banner);
}
