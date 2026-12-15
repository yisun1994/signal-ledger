import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const html=readFileSync('index.html','utf8')
new Function(html.split('<script>')[1].split('</script>')[0])
const f=JSON.parse(readFileSync('public/feed.json'))
assert.equal(f.schema,1)
assert.equal(new Set(f.rows.map(x=>x.id)).size,f.rows.length)
assert.equal(Object.keys(f.sources).length,4)
assert.ok(f.rows.length>0&&f.companies>4000)
for(let x of f.rows){
 assert.ok(['zj','cn','tw','otc'].includes(x.src))
 assert.ok(Number.isFinite(x.score)&&x.score>=0&&x.score<=100)
 assert.ok(/^\d{4}(\d{2})?$/.test(x.code))
 assert.ok(/^[a-z0-9-]+$/i.test(x.id))
 assert.ok(x.name&&x.first&&x.date)
 assert.ok(/^https:\/\/(ggzy\.zj\.gov\.cn|pdf\.dfcfw\.com|openapi\.twse\.com\.tw|www\.tpex\.org\.tw)\//.test(x.url))
 if(x.joint)assert.equal(x.ratio,null)
 if(x.src==='zj')assert.ok(x.amount>0&&x.base>=0)
 if(x.src==='tw'||x.src==='otc')assert.ok(Math.abs(x.yoy-(x.sales/x.prior-1)*100)<0.051)
}
console.log('Verified',f.rows.length,'unique signals at',f.at)
import {assign,patch,result,read} from './market.mjs'
import {classify} from './rules.mjs'
new Function(readFileSync('research.html','utf8').split('<script>')[1].split('</script>')[0])
const test={when:'2026-01-02 09:30'}
assign(test,{'2026-01-02':95,'2026-01-05':100,'2026-01-06':102})
assert.equal(test.days[0],'2026-01-05')
patch(test,{'2026-01-05':10})
assert.equal(result(test,1),null)
patch(test,{'2026-01-06':11})
assert.ok(Math.abs(result(test,1).excess-8)<1e-9)
assert.equal(result(test,4),null)
const t=read('public/tracking.json'),h=read('replay-scored.json'),eco=read('public/projects.json')
assert.ok(f.rows.every(a=>t.rows.some(b=>b.id===a.id)))
assert.equal(new Set(h.rows.map(x=>x.code+x.when.slice(0,10))).size,h.rows.length)
for(const r of [...t.rows,...h.rows]){
 if(r.days)assert.ok(r.days[0]>r.when.slice(0,10))
 for(let i=1;i<=4;i++)assert.deepEqual(result(r,i),r.returns[i-1])
}
assert.ok(eco.rows.every(r=>r.url.startsWith('https://www.mee.gov.cn/ywdt/gsgg/gongshi/')))
console.log('Verified',t.rows.length,'forward,',h.rows.length,'replayed,',eco.rows.length,'EIA')
new Function(readFileSync('us.html','utf8').split('<script>')[1].split('</script>')[0])
const us=read('public/us.json')
for (const [k,v] of Object.entries(us.groups)){
 if(!v.at)continue
 if(k==='air')assert.ok(v.windows.length===3&&v.windows.every(w=>w.now>0&&w.prior>0))
 else if(k==='med')for(const x of v.rows)for(const s of x.stats)assert.equal(s.count,new Set(s.records.map(a=>a.key)).size)
 else for(const s of v.stats){
  assert.equal(s.net,s.awards.reduce((sum,x)=>sum+x.net,0))
  assert.equal(s.remaining,s.net-Math.max(0,...s.awards.map(a=>a.net)))
  assert.ok(s.awards.every(x=>!/^Department of (Defense|War)/i.test(x.agency)))
 }
}
console.log('US snapshot checked',us.at)
new Function(readFileSync('compute.html','utf8').split('<script>')[1].split('</script>')[0])
const cg=read('public/compute.json').groups
for(const [key,v] of Object.entries(cg)){
 if(!v.at)continue
 if(v.posts)assert.ok(v.physical<=v.total&&v.posts.length===v.physical)
 if(v.cash){
  assert.equal(v.cash.end,v.inventory.end)
  assert.ok(v.cash.start<v.cash.end&&Number.isFinite(v.cash.now[4]))
  for(const a of [v.cash.now,v.cash.prior])assert.ok(a.length===5&&a.every(n=>n===null||Number.isFinite(n)))
 }
 if(v.prices)assert.ok(Object.values(v.prices).every(n=>n>0&&n<1000))
 if(v.ticker&&v.rows)assert.ok(v.rows.every(q=>q.val>0&&q.end<=q.filed))
 if(key==='akgpu')assert.ok(v.rows.every(r=>r.used>=0&&r.used<=r.qty))
 if(key==='build')assert.ok(v.stats.every(r=>r.known<=r.count&&r.issued<=r.count))
}
console.log('Compute research verified')