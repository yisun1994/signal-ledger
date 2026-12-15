import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {record} from './journal.mjs'
const dir=process.argv[2]||'public'
const html=readFileSync(dir+'/review.html','utf8')
new Function(html.split('<script>')[1].split('</script>')[0])
const {rows,replay}=JSON.parse(html.split('id="data-review">')[1].split('</script>')[0])
const keys=new Set()
for(const r of rows){
 const key=r.code+'|'+r.day
 assert(!keys.has(key));keys.add(key)
 assert(r.points.length===4&&r.points.every(p=>!p||(p[0]>r.after&&p[1]>0&&p[2]>0)))
}
const last=new Map()
for(const t of replay.trades){
 assert(t.signal<t.start&&t.start<t.end&&t.end<=replay.end)
 assert(t.days>1&&t.days<=20&&t.entry>t.high&&t.entry<=t.limit)
 assert(t.base>0&&t.last>0&&t.exit>0)
 assert(!last.has(t.code)||last.get(t.code)<=t.signal)
 last.set(t.code,t.end)
}
const avg=replay.trades.reduce((n,t)=>n+100*(t.exit/t.entry-t.last/t.base)-.2,0)/replay.trades.length
assert.equal(avg.toFixed(2),'-1.65')
assert.equal(replay.trades.length,119)
const r={code:'TEST',market:'美股',q:{day:'2026-12-14',high:1000,low:850,close:900}}
const plan={at:'2026-12-15 16:30',rows:[r]},days=['14','15','16','17','18','21','22','23'].map(d=>'2026-12-'+d)
const fake=ds=>({end:r.q.day,groups:{SPY:{rows:ds.map(d=>[d,0,0,500])},TEST:{rows:ds.map(d=>[d,0,0,800])}}})
let log=record({rows:[],days:[]},plan,fake(days.slice(0,1)),()=> '观察')
assert.deepEqual(log.rows[0].points,[null,null,null,null])
const missing=fake(days)
missing.groups.TEST.rows.splice(3,1)
log=record(log,plan,missing,()=> '防守')
assert.equal(log.rows.length,1)
assert.equal(log.rows[0].state,'观察')
assert.equal(log.rows[0].points[0][0],days[2])
assert.equal(log.rows[0].points[1],null)
assert.equal(log.rows[0].points[2][0],days[7])
assert.equal(log.rows[0].points[3],null)
log=record(log,plan,fake(days),()=> '防守')
assert.equal(log.rows[0].points[1][0],days[3])
console.log('Verified replay, duplicate, missing and pending data',replay.trades.length,rows.length)