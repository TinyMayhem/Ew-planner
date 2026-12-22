import {readOnlyDocument} from './r4-read-only.mjs';
import {sessionUser,hasUtwReadOnly} from './r4-auth.mjs';
import {authorizedReadAccess} from '../api/r4-planner.mjs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex,nofollow','Content-Type':'text/html; charset=utf-8'};
const page=String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#09291f">
<title>Member Reports | UTW R4</title>
<link rel="stylesheet" href="/assets/hub.css"><link rel="stylesheet" href="/assets/forest.css">
<link rel="stylesheet" href="/assets/r4-stats.css"><link rel="stylesheet" href="/assets/r4-reports.css?v=watchlist2"></head>
<body>
<header><div class="container"><a class="brand" href="/">✦ UTW <span class="brand-gold">HUB</span><small>UNITED · TOGETHER · WE WIN</small></a>
<nav aria-label="R4 navigation"><a href="/r4-planner">R4 Command Centre</a><a href="/r4-stats">Member Stats</a><a href="/r4-reports" aria-current="page">Reports</a></nav></div></header>
<section class="hero stat-hero"><div class="container"><span class="eyebrow">PRIVATE · UTW R4 / R5</span>
<h1>Member Performance Reports</h1><p>Find patterns in VS scores and alliance donations. Every flag links back to actual uploaded results.</p></div></section>
<main class="container stats-main reports-main">
<section class="panel report-filter-panel" aria-label="Report filters">
<div class="report-heading"><div><h2>Choose what to review</h2><p class="stat-muted">Select a period or use All recorded history. Results use only verified uploaded snapshots.</p></div><button class="stat-button" id="report-export" type="button" disabled>Export report CSV</button></div>
<form id="report-form">
<div class="report-filters">
<label>Time period<select id="report-preset"><option value="all">All recorded history</option><option value="4">Last 4 weeks</option><option value="8">Last 8 weeks</option><option value="12">Last 12 weeks</option><option value="custom">Custom dates</option></select></label>
<label>From date<input id="report-from" type="date"></label>
<label>Through date<input id="report-to" type="date" required></label>
<label>Season<select id="report-season"><option value="">All seasons</option><option value="post-s5">Post Season 5</option><option value="s6">Season 6</option></select></label>
<label>Members<select id="report-roster"><option value="latest">Latest VS roster</option><option value="all">Entire member directory</option></select></label>
<label>Daily VS minimum<input id="report-daily" type="number" min="0" step="100000" value="7200000"></label>
<label>Weekly VS minimum<input id="report-weekly" type="number" min="0" step="1000000" value="42000000"></label>
<label>Weekly donation minimum<input id="report-donations" type="number" min="0" step="1" value="1"></label>
<label>Minimum recorded results<input id="report-samples" type="number" min="1" max="100" value="2"></label>
<label>Misses in at least (%)<input id="report-percent" type="number" min="1" max="100" value="50"></label>
</div>
<div class="report-actions"><button class="stat-button primary" id="report-run" type="submit">Generate report</button>
<button type="button" class="stat-button" id="report-reset">Reset filters</button></div>
</form>
</section>
<p id="report-message" role="status" aria-live="polite">Loading report…</p>
<section class="stat-card" id="member-watchlist">
<div class="report-heading"><div><span class="eyebrow">PRIVATE R4 REVIEW · LAST 28 COMPLETED DAYS</span><h2>Member Watchlist</h2><p class="stat-muted">Review recurring concerns across the last 28 days. DS participation earns credit only.</p></div><button class="stat-button" id="watch-refresh" type="button">Refresh</button></div>
<div class="watch-toolbar"><label>View<select id="watch-filter"><option value="multi">Multiple categories / priority</option><option value="all-flags">All flagged members</option><option value="all">All active members</option></select></label><label>Find member<input id="watch-search" type="search" placeholder="In-game name"></label></div>
<p id="watch-status" role="status" class="stat-muted">Loading watchlist…</p>
<div id="watch-summary" class="report-summary"></div>
<div id="watch-rows" class="watch-list" aria-live="polite"></div>
<details class="watch-disclosure"><summary>Scoring and settings</summary><div class="watch-toolbar"><label>Weekly donation review target<input id="watch-donation" type="number" min="0" max="1000000000" step="1000" value="25000"></label></div><p>Risk weights: weekly VS 25, daily VS 15, confirmed war attendance 35, unanswered finalized polls 15, donations 10. Only repeated issues count except a verified war no-show. Weekly and daily VS count as one independent category. DS awards 2 credit points per recorded event date (maximum 6) and cannot create a flag. A No vote is not a no-show. Missing uploads, unselected DS members, unknown attendance and excused absences do not count against a member. Risk points are not percentages or automatic removal decisions. Donation target is a proposed review threshold, not an alliance rule.</p></details>
<details class="watch-disclosure" id="watch-evidence-box"><summary>Record verified war attendance / reset review history</summary><form id="watch-evidence-form" class="report-filters">
<label>Member<select id="watch-member" required></select></label><label>Date (ST)<input id="watch-date" type="date" required></label><label>Evidence<select id="watch-kind"><option value="war">War attendance</option><option value="review_start">New member / account owner reset</option></select></label><label>War name / event ID<input id="watch-event" maxlength="100" placeholder="SVS, TP, Goldvein etc."></label><label>Status<select id="watch-attendance"><option value="attended">Attended</option><option value="missed">Confirmed missed, unexcused</option><option value="no_show">Confirmed committed no-show</option><option value="excused">Excused</option><option value="unknown">Unknown / clear evidence</option></select></label><label>Notes / verification<input id="watch-note" maxlength="500" placeholder="Reason or evidence"></label><button class="stat-button" type="submit" id="watch-save">Save evidence</button></form><p class="stat-muted">Use the same member, date and war label to correct an existing entry. For a reset, choose the first date of the new membership or ownership; choose Unknown to clear that reset. Only record confirmed attendance. Unknown is never a penalty.</p></details>
</section>
<section class="stat-card" id="poll-participation">
<div class="report-heading"><div><span class="eyebrow">POLL RESPONSES · NOT VERIFIED ATTENDANCE</span><h2>Poll Participation</h2><p class="stat-muted">Which members frequently vote No, and who repeatedly does not answer. Uses finalized poll responses only, with at least 3 eligible polls by default.</p></div><a class="stat-button" href="/r4-polls#reports">Open full Poll Tracker</a></div>
<p id="embedded-poll-status" class="stat-muted" role="status">Loading poll participation…</p>
<div class="report-summary" id="embedded-poll-counts"></div>
<div class="report-heading"><h3>Frequent No responses</h3><h3>Repeated nonresponses</h3></div>
<div class="poll-report-embedded"><div id="embedded-poll-no"></div><div id="embedded-poll-missing"></div></div>
</section>
<section class="report-results" id="report-results" hidden>
<div id="report-summary" class="report-summary" aria-label="Report summary"></div>
<article class="stat-card report-data-notice"><h2>Data coverage and fairness checks</h2><div id="report-coverage"></div>
<p class="stat-muted">A missing screenshot, missing upload, or a name absent from a snapshot is <strong>not</strong> counted as zero or a missed minimum. Reports are supporting evidence for R4 review, not automatic removal decisions. Screenshot recognition and nickname matching must be checked.</p></article>
<article class="stat-card">
<div class="report-heading"><div><h2>Members</h2><p class="stat-muted" id="report-count"></p></div>
<div class="report-table-controls">
<label>Show<select id="report-view"><option value="any_issue">All repeated issues</option><option value="repeated_vs">Repeated VS misses</option><option value="daily">Repeated daily VS misses</option><option value="weekly">Repeated weekly VS misses</option><option value="always_vs">Always below VS minimum (recorded)</option><option value="below_donations">Repeatedly below donation target</option><option value="zero_donations">Recorded zero donations</option><option value="no_vs_data">No VS scores recorded</option><option value="no_donation_data">No donation scores recorded</option><option value="all">All members</option></select></label>
<label>Find member<input id="report-search" type="search" placeholder="Search in-game name"></label></div></div>
<div class="report-table-scroll"><table class="stat-table report-table"><thead><tr>
<th scope="col">Member</th><th scope="col">Daily VS</th><th scope="col">Weekly VS</th><th scope="col">Donations</th><th scope="col">Evidence / details</th></tr></thead>
<tbody id="report-rows"></tbody></table></div>
<p id="report-empty" class="stat-empty" hidden>No members match these filters. Try All members or a longer date range.</p>
</article></section>
</main><footer class="footer"><div class="container">UTW R4 · Private evidence-based reports · No data means unknown, not zero.</div></footer>
<script type="module" src="/assets/r4-reports.js"></script><script type="module" src="/assets/r4-watchlist.js?v=3"></script><script type="module" src="/assets/r4-poll-reports-embed.js?v=20261117"></script><link rel="stylesheet" href="/assets/r4-polls.css?v=20261117">
<script type="module" src="/assets/r4-es.js?locale=v1"></script><script type=module src=/assets/support-corner.js></script><script type=module src=/assets/r4-quick-jump.js?v=2></script><script type=module src=/assets/r4-workspace-nav.js?v=2></script></body></html>`;
export async function GET(request){
 if(!await authorizedReadAccess(request))return new Response(null,{status:303,headers:{...headers,Location:'/r4-planner'}});
 return new Response(hasUtwReadOnly(await sessionUser(request))?readOnlyDocument(page):page,{headers});
}
