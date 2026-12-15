import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cutoff,parse,symbols} from './quotes.mjs'
import {quote} from './trade-rules.mjs'
const dir=process.argv[2]||'public'
const html=readFileSync(dir+'/trade.html','utf8'),script=html.split('<script>')[1].split('</script>')[0]
new Function(script)
const {decide,size}=new Function(script.split('let db,held')[0]+';return {decide,size}')()
assert.equal(cutoff(new Date('2026-12-14T22:59:00Z')),'2026-12-11')
assert.equal(cutoff(new Date('2026-12-14T23:00:00Z')),'2026-12-14')
assert.throws(()=>parse({data:{symbol:'A'}},'B','2026-12-14'))
const at='2026-12-15 09:15',now=Date.parse('2026-12-15T02:00Z')
const r={market:'美股',at,until:'2026-10-31',bias:1,q:{close:1000,low:900,high:1100,limit:1200,expires:now+50000,at}}
for(const [price,expected] of [[900,'待突破'],[899,'防守'],[1100,'待突破'],[1101,'试仓候选'],[1200,'试仓候选'],[1201,'不追高']]){
 const t={...r,q:{...r.q,close:price}}
 assert.equal(decide(t,now),expected)
 for(const p of [{failed:true},{q:null},{at:null},{q:{...t.q,failed:true}},{until:'2025-10-31'}])assert.equal(decide({...t,...p},now),'待核实')
 assert.equal(decide(t,now+50000),'待核实')
}
assert.equal(decide({...r,bias:-1},now),'回避')
assert.equal(decide({...r,bias:0},now),'观察')
assert.equal(size(2000,1800,5000,20000),10)
assert.equal(size(2000,1800,400,20000),2)
assert.equal(size(2000,1800,100,1000),0)
assert.equal(size(1800,1800,400,20000),null)
const {rows}=JSON.parse(html.split('id="data-trade">')[1].split('</script>')[0])
const raw=JSON.parse(readFileSync(dir+'/quotes.json'))
assert.equal(rows.filter(r=>r.market==='美股').length,symbols.length)
for(const s of symbols){
 const row=rows.find(r=>r.code===s)
 assert.deepEqual(row.q,quote(raw.groups[s]))
 if(row.q)assert(row.q.limit>=row.q.high&&row.q.low<=row.q.high&&row.q.low>0)
}
console.log('Trade validation passed',rows.length,rows.filter(r=>r.q).length)