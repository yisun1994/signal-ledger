import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const horizons=[0,1,5,20]
const dayNY=instant=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(instant)
export function record(prior,plan,quotes,decide){
 const now=Date.parse(plan.at.replace(' ','T')+'+08:00')
 assert.ok(Number.isFinite(now))
 const rows=prior.rows.slice(),days=new Set(prior.days),seen=new Set(rows.map(r=>r.code+'|'+r.day))
 const bench=quotes.groups.SPY
 if(bench&&!bench.failed)for(const [d] of bench.rows)days.add(d)
 const calendar=[...days].sort()
 for(const r of plan.rows.filter(r=>r.market==='美股')){
  const day=r.q?.day
  if(!day||seen.has(r.code+'|'+day)||day!==quotes.end)continue
  const state=decide(r,now)
  rows.push({code:r.code,day,at:plan.at,after:dayNY(now),state,close:r.q.close,high:r.q.high,limit:r.q.limit,low:r.q.low,period:r.period,facts:r.facts,points:[null,null,null,null]})
  seen.add(r.code+'|'+day)
 }
 for(const r of rows){
  const g=quotes.groups[r.code]
  if(!g?.rows||g.failed||!bench?.rows||bench.failed||r.points.every(Boolean))continue
  const i=calendar.findIndex(d=>d>r.after)
  if(i<0||!calendar.includes(r.day))continue
  // A missing multi-week window cannot become an artificial next session.
  const start=calendar.indexOf(r.day)
  for(const [index,h] of horizons.entries()){
   const d=calendar[i+h]
   if(!d||r.points[index])continue
   if(calendar.slice(start+1,i+h+1).some((t,j)=>Date.parse(t)-Date.parse(calendar[start+j])>5*864e5))continue
   const a=g.rows.find(t=>t[0]===d),b=bench.rows.find(t=>t[0]===d)
   if(a&&b)r.points[index]=[d,a[3],b[3]]
  }
 }
 return {at:plan.at,days:calendar,rows}
}
export function journal(folder,plan,quotes){
 const path=folder+'/journal.json'
 const prior=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{days:[],rows:[]}
 const source=readFileSync('trade.html','utf8').split('const timeCN=')[1].split('function size(')[0]
 const decide=new Function('const timeCN='+source+';return decide')()
 return record(prior,plan,quotes,decide)
}