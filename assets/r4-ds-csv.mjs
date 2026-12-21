import {parseCsv} from './r4-csv-utils.mjs';
import {normalizeIgn,levenshtein} from './r4-ocr-parser.mjs';
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').normalize('NFKC').toLowerCase();
export function parseDsCsvOutcome(raw){
 const {head,matrix}=parseCsv(raw);
 const col=head.findIndex(h=>['outcome','result','winloss','winlose','matchresult'].includes(norm(h).replace(/[^a-z]/g,'')));
 if(col<0)return null;
 const results=new Set();
 for(const row of matrix){
  const value=norm(row[col]);if(!value)continue;
  if(['win','won','w','victory'].includes(value))results.add('win');
  else if(['loss','lose','lost','l','defeat'].includes(value))results.add('loss');
  else throw Error('Invalid match result: '+row[col]+'. Use Win or Loss.');
 }
 if(results.size>1)throw Error('A team CSV must have one consistent match result. Split different matches into separate files.');
 return [...results][0]||null;
}
export function parseDsCsvOpponent(raw){
 const {head,matrix}=parseCsv(raw);
 const col=head.findIndex(h=>['opponent','opponentname','opponentalliance','opponentserveralliance','enemy','enemyalliance','opposingalliance'].includes(norm(h).replace(/[^a-z]/g,'')));
 if(col<0)return null;
 const opponents=new Map();
 for(const row of matrix){
  const value=String(row[col]??'').trim().replace(/\s+/g,' ');if(!value)continue;
  if(value.length>120||/[\x00-\x1f\x7f]/.test(value))throw Error('Opponent must be at most 120 characters.');
  opponents.set(norm(value),value);
 }
 if(opponents.size>1)throw Error('A team CSV must have one opponent. Split different matches into separate files.');
 return [...opponents.values()][0]||null;
}
export function parseDsCsv(raw){
 const {head,matrix}=parseCsv(raw);
 const names=head.map(h=>norm(h).replace(/[ _-]+/g,''));
 const n=names.findIndex(h=>['membername','member','playername','player','ign','commander','commandername','name','nickname'].includes(h));
 const p=names.findIndex(h=>['points','score','scores','dsscore','dspoints','totalpoints','total','point'].includes(h));
 if(n<0||p<0||n===p)throw Error('CSV needs member_name and points columns (or player and score).');
 if(matrix.length>200)throw Error('Upload at most 200 DS players per file.');
 const seen=new Set();
 return matrix.map((row,i)=>{
  const name=String(row[n]??'').trim().replace(/\s+/g,' ');
  const raw=String(row[p]??'').trim().replace(/[\s,]/g,'');
  const match=/^(\d+(?:\.\d+)?)([kmb])?$/i.exec(raw);
  const points=match?Number(match[1])*({k:1e3,m:1e6,b:1e9}[String(match[2]||'').toLowerCase()]||1):NaN;
  if(!name||name.length>60||!Number.isSafeInteger(points)||points<0)throw Error('Invalid player name or score on CSV row '+(i+2)+'.');
  const key=norm(name);if(seen.has(key))throw Error('Duplicate name: '+name);seen.add(key);
  return {name,points};
 });
}
// Use the same active roster and saved nicknames as other R4 importers.
// Preserve exact names first; only then fold common OCR/decorative differences.
const compact=value=>normalizeIgn(value).normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
const visual=value=>value.replace(/[o0]/g,'0').replace(/[il1]/g,'1');
const tokenKeys=value=>normalizeIgn(value).split(/[^\p{L}\p{N}]+/u).map(compact).filter(k=>k.length>=4);
function rosterIndex(members,aliases){
 const active=(members||[]).filter(m=>m&&!m.archived_at),byId=new Map(active.map(m=>[m.id,{id:m.id,name:m.display_name,labels:[m.display_name]}]));
 for(const a of aliases||[]){const m=byId.get(a.member_id);if(m){if(a.alias)m.labels.push(a.alias);if(a.alias_key)m.labels.push(a.alias_key)}}
 return [...byId.values()].map(m=>({...m,exact:new Set(m.labels.map(norm)),keys:[...new Set(m.labels.map(compact).filter(Boolean))],tokens:new Set(m.labels.flatMap(tokenKeys))}));
}
function rankKeys(name,index){
 const key=compact(name),tokens=tokenKeys(name);
 return index.map(m=>{
  let score=0,distance=Infinity;
  for(const k of m.keys){
   if(!key)continue;
   const d=levenshtein(key,k),similarity=1-d/Math.max(key.length,k.length);
   if(similarity>score||(similarity===score&&d<distance)){score=similarity;distance=d}
  }
  // Token overlap is useful for ordering suggestions, never auto-confirmation.
  const tokenMatch=tokens.some(t=>m.tokens.has(t));
  return {id:m.id,name:m.name,score:Math.max(0,score),distance,tokenMatch};
 }).sort((a,b)=>b.score-a.score||a.distance-b.distance||a.name.localeCompare(b.name));
}
export function rankDsCsvMatches(name,members,aliases){
 return rankKeys(name,rosterIndex(members,aliases)).sort((a,b)=>Math.max(b.score,b.tokenMatch?0.75:0)-Math.max(a.score,a.tokenMatch?0.75:0)||b.score-a.score||a.name.localeCompare(b.name));
}
export function matchDsCsvRows(rows,members,aliases){
 const index=rosterIndex(members,aliases);
 return rows.map(row=>{
  const exact=index.filter(m=>m.exact.has(norm(row.name)));
  if(exact.length===1)return {...row,memberId:exact[0].id,matchType:'exact'};
  if(exact.length>1)return {...row,memberId:null,matchType:'ambiguous'};
  const key=compact(row.name);
  if(!key)return {...row,memberId:null,matchType:'unmatched'};
  const folded=index.filter(m=>m.keys.includes(key));
  if(folded.length===1)return {...row,memberId:folded[0].id,matchType:'normalized'};
  if(folded.length>1)return {...row,memberId:null,matchType:'ambiguous'};
  // Single visually confusable O/0 or I/l/1 on longer names. A second
  // possible member disqualifies the match.
  const looksSame=key.length>=7?index.filter(m=>m.keys.some(k=>k.length===key.length&&visual(k)===visual(key)&&levenshtein(k,key)===1)):[];
  if(looksSame.length===1)return {...row,memberId:looksSame[0].id,matchType:'normalized'};
  if(looksSame.length>1)return {...row,memberId:null,matchType:'ambiguous'};
  const ranked=rankKeys(row.name,index),best=ranked[0],second=ranked[1];
  if(key.length>=7&&best&&best.score>=0.9&&best.distance<=2&&(!second||best.score-second.score>=0.05))
   return {...row,memberId:best.id,matchType:'high-confidence'};
  return {...row,memberId:null,matchType:'unmatched'};
 });
}
// Do not save duplicate identities, even if both names individually matched.
export function dsCsvReviewState(rows){
 const counts=new Map();
 for(const row of rows)if(row.memberId)counts.set(row.memberId,(counts.get(row.memberId)||0)+1);
 const matched=[],issues=[];
 rows.forEach((row,index)=>{
  if(!row.memberId)issues.push({index,reason:row.matchType==='ambiguous'?'Ambiguous match':'Unmatched name'});
  else if(counts.get(row.memberId)>1)issues.push({index,reason:'Duplicate member selection'});
  else matched.push(index);
 });
 return {matched,issues,unmatched:issues.filter(i=>!rows[i.index].memberId).length,duplicates:issues.filter(i=>rows[i.index].memberId).length};
}
