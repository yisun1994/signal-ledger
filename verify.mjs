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