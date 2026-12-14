// Navigation model: one focused view, direct links, no data writes.
export const statsViews={
 overview:[['vs-weekly','Weekly VS','weekly-vs'],['donations','Donations','weekly-donations-heading'],['vs-missing','Missing VS scores','missing-vs-heading'],['vs-under','Under 7.2M VS','under-vs-heading']],
 duel:[],
 members:[['member-directory','Member directory','member-directory-heading'],['member-fix','Fix names & merge','member-fix-heading']],
 thp:[['thp-current','THP tracker','thp-summary'],['thp-upload','Upload THP','thp-upload-queue'],['thp-pending','Pending THP updates','thp-review-panel']],
 ds:[['ds-scores','Team scores','ds-ranked-scores'],['ds-upload','Upload results','ds-csv-card'],['ds-no-shows','No-shows','ds-no-shows'],['ds-history','Upload history','ds-upload-history']],
 trains:[['train-assign','Assign trains','double-train-desk'],['train-calendar','Train calendar','full-train-calendar'],['train-checker','History checker','train-history-checker'],['train-history','Assignment history','train-history'],['train-legacy','Historical editor','historical-train-scheduler'],['train-exceptions','Exception rules','exception-save'],['train-rotation','Weekly calendar & rotation','double-week'],['train-public','Members Den preview','double-public']],
 vsarchive:[['vs-archive','VS results archive','vs-week-title']],
 scanner:[],uploads:[['import','Import CSV','bulk-import-heading'],['import-history','Import history','import-history-heading']]
};
export const pollViews=[['poll-overview','Overview & professions','poll-active-title'],['poll-upload','Upload votes','poll-review-list'],['poll-correct','Late votes & corrections','poll-late-heading'],['poll-missing','Missing responders','poll-missing'],['poll-responses','Saved responses','poll-votes-yes'],['poll-attendance','Actual attendance','poll-attendance-section'],['poll-history','Revision history','poll-history'],['poll-reports','Participation reports','poll-report-section']];
export const reportViews=[['watchlist','Member watchlist','member-watchlist'],['performance','Performance report','report-results'],['participation','Poll participation','poll-participation']];
export const nicknameViews=[['nickname-edit','Manage nicknames','nickname-member'],['nickname-new','Add members','new-members'],['nickname-week','Weekly name changes','this-week'],['nickname-roster','Active roster','nickname-roster-heading'],['nickname-archive','Archived members','archived-members'],['nickname-help','Help','nickname-help-heading']];
export const statsTabForFocus=focus=>Object.entries(statsViews).find(([,views])=>views.some(v=>v[0]===focus))?.[0];
export const toolsFor=alliance=>alliance==='von'?[
 ['Operations',[['Command Centre','/r4-planner?alliance=von'],['Weekly Checklist','/r4-planner?alliance=von&section=checklist'],['R4 Departments','/r4-planner?alliance=von&section=roles'],['Gold Vein Planner','/r4-planner?view=goldvein'],['Alliance Duel','/r4-planner?alliance=von&duel=1']]]
]:[
 ['Command Centre',[['Home','/r4-planner'],['Weekly Checklist','/r4-planner?section=checklist'],['R4 Departments','/r4-planner?section=roles']]],
 ['War & events',[['Poll Tracker','/r4-polls'],['War Attendance','/r4-polls?focus=poll-attendance'],['Desert Storm','/r4-stats?tab=ds&focus=ds-scores'],['Gold Vein Planner','/r4-planner?view=goldvein'],['Hive Planner','/r4-hive']]],
 ['Members & rewards',[['Train Desk','/r4-stats?tab=trains&focus=train-assign'],['Member Directory','/r4-stats?tab=members&focus=member-directory'],['THP Tracker','/r4-stats?tab=thp'],['Nickname Manager','/r4-nicknames'],['Member Checklist Manager','/daily-checklist.html?edit=1']]],
 ['Performance',[['Rankings & donations','/r4-stats?tab=overview'],['VS Archive','/r4-stats?tab=vsarchive'],['Data imports','/r4-stats?tab=uploads'],['Screenshot scanner','/r4-stats?tab=scanner'],['Member Performance','/r4-reports'],['Alliance Duel','/r4-planner?duel=1']]]
];
export const defaultFocus=(views,requested)=>views.some(v=>v[0]===requested)?requested:views[0]?.[0]||'';
