import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertTime,parseTime,announcement} from '../assets/time-converter-core.js';
test('24-hour inputs accept compact and colon forms and reject invalid times',()=>{for(const [input,expected] of [['1200','1200'],['12:00','1200'],['700','0700'],['7','0700'],['0','0000'],['23:59','2359']])assert.equal(parseTime(input).text,expected);for(const input of ['2400','1260','25:00','abc','','12:5'])assert.throws(()=>parseTime(input));});
test('seasonal clock rules differ while Korea and Saskatchewan remain fixed',()=>{const winter=convertTime('1200',new Date('2025-01-13T18:00:00Z')),summer=convertTime('1200',new Date('2025-07-13T18:00:00Z'));const clock=(data,id)=>data.locations.find(l=>l.id===id).time;assert.equal(clock(winter,'toronto'),'0900');assert.equal(clock(summer,'toronto'),'1000');assert.equal(clock(winter,'vancouver'),'0600');assert.equal(clock(summer,'vancouver'),'0700');for(const data of [winter,summer]){assert.equal(clock(data,'seoul'),'2300');assert.equal(clock(data,'regina'),'0800');}assert.equal(clock(winter,'santiago'),'1100');assert.equal(clock(summer,'santiago'),'1000');assert.equal(clock(winter,'stjohns'),'1030');assert.equal(clock(winter,'kolkata'),'1930');});
test('server midnight and late hours mark calendar rollover in copied text',()=>{const now=new Date('2026-10-13T18:00:00Z');let result=convertTime('0000',now);assert.equal(result.locations.find(l=>l.id==='vancouver').dayShift,-1);assert.match(announcement(result,['vancouver']),/1900 PCT \(-1 day\)/);result=convertTime('2359',now);assert.equal(result.locations.find(l=>l.id==='seoul').dayShift,1);assert.match(announcement(result,['seoul']),/1059 KST \(\+1 day\)/);assert.equal(announcement(result,[]),'2359 ST');});
test('today means the Noronha server day even when UTC is already tomorrow',()=>{const result=convertTime('1200',new Date('2026-10-14T01:00:00Z'));assert.equal(result.serverDate,'2026-10-13');assert.equal(result.locations.find(l=>l.id==='seoul').date,'2026-10-13');assert.equal(new Set(result.locations.map(l=>l.id)).size,result.locations.length);});

test('Vancouver and Alberta keep permanent offsets while US switches on November 1, 2026',()=>{
 const dates=['2026-10-31T18:00:00Z','2026-11-01T18:00:00Z','2026-11-19T18:00:00Z','2027-01-15T18:00:00Z','2027-07-15T18:00:00Z'];
 const time=(d,id)=>convertTime('1200',new Date(d)).locations.find(l=>l.id===id);
 for(const date of dates){const v=time(date,'vancouver');assert.equal(v.time,'0700');assert.equal(v.offsetMinutes,-420);assert.equal(v.code,'PCT');}
 assert.equal(time(dates[0],'losangeles').time,'0700');
 assert.equal(time(dates[1],'losangeles').time,'0600');
 assert.equal(time(dates[2],'edmonton').time,'0800');
 assert.equal(time(dates[2],'toronto').time,'0900');
 assert.equal(time(dates[2],'london').time,'1400');
 assert.equal(time(dates[2],'berlin').time,'1500');
 assert.equal(time(dates[2],'santiago').time,'1100');
 assert.equal(time(dates[2],'seoul').time,'2300');
 assert.equal(time(dates[2],'jakarta').time,'2100');
 assert.match(announcement(convertTime('1200',new Date(dates[2])),['vancouver']),/0700 PCT/);
});
test('Vancouver retains historical PST and begins permanent Pacific Time at its March 2026 transition',()=>{
 const before=convertTime('1200',new Date('2026-03-07T14:00:00Z')).locations.find(l=>l.id==='vancouver');
 const after=convertTime('1200',new Date('2026-03-08T14:00:00Z')).locations.find(l=>l.id==='vancouver');
 assert.equal(before.time,'0600');assert.equal(before.offsetMinutes,-480);
 assert.equal(after.time,'0700');assert.equal(after.offsetMinutes,-420);
});

test('2026 European and North American fall clock changes use their respective dates',()=>{
 const byCity=(day,id)=>convertTime('1200',new Date(day+'T18:00:00Z')).locations.find(l=>l.id===id).time;
 assert.equal(byCity('2026-10-24','london'),'1500');
 assert.equal(byCity('2026-10-25','london'),'1400');
 assert.equal(byCity('2026-10-24','berlin'),'1600');
 assert.equal(byCity('2026-10-25','berlin'),'1500');
 assert.equal(byCity('2026-10-25','losangeles'),'0700');
 assert.equal(byCity('2026-11-01','losangeles'),'0600');
 assert.equal(byCity('2026-11-01','vancouver'),'0700');
});
test('the March 2026 Vancouver change happens at exactly 10:00 UTC',()=>{
 const now=new Date('2026-03-08T18:00:00Z');
 const before=convertTime('0759',now).locations.find(l=>l.id==='vancouver');
 const after=convertTime('0800',now).locations.find(l=>l.id==='vancouver');
 assert.equal(before.time,'0159');assert.equal(before.offsetMinutes,-480);
 assert.equal(after.time,'0300');assert.equal(after.offsetMinutes,-420);
});

test('December 2026 correctly distinguishes Canadian permanent time and US standard time',()=>{
 const result=convertTime('1200',new Date('2026-12-26T14:00:00Z'));
 const expected={vancouver:['0700','PCT',-420],edmonton:['0800','ABT',-360],winnipeg:['0900','MBT',-300],losangeles:['0600','PST',-480],denver:['0700','MST',-420],chicago:['0800','CST',-360],newyork:['0900','EST',-300],toronto:['0900','EST',-300],london:['1400','GMT',0],berlin:['1500','CET',60],sydney:['0100','AEDT',660],auckland:['0300','NZDT',780]};
 for(const [id,values] of Object.entries(expected)){const l=result.locations.find(l=>l.id===id);assert.deepEqual([l.time,l.code,l.offsetMinutes],values,id);}
 assert.equal(announcement(result,['vancouver','losangeles']), '1200 ST | 0700 PCT | 0600 PST');
});
test('US spring and fall changes do not shift the three permanent Canadian time zones',()=>{
 for(const [date,la,code] of [['2027-03-13','0600','PST'],['2027-03-14','0700','PDT'],['2027-11-06','0700','PDT'],['2027-11-07','0600','PST']]){
  const result=convertTime('1200',new Date(date+'T18:00:00Z'));
  const location=id=>result.locations.find(l=>l.id===id);
  assert.deepEqual([location('losangeles').time,location('losangeles').code],[la,code]);
  for(const [id,time,abbreviation] of [['vancouver','0700','PCT'],['edmonton','0800','ABT'],['winnipeg','0900','MBT']])assert.deepEqual([location(id).time,location(id).code],[time,abbreviation]);
 }
});
test('the November 2026 permanent Alberta and Manitoba changes do not fall back',()=>{
 const result=convertTime('0000',new Date('2026-11-02T14:00:00Z'));
 assert.equal(result.locations.find(l=>l.id==='edmonton').time,'2000');
 assert.equal(result.locations.find(l=>l.id==='winnipeg').time,'2100');
 assert.equal(result.locations.find(l=>l.id==='losangeles').time,'1800');
});
