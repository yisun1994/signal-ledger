import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {plans} from './trade-rules.mjs'
import {journal} from './journal.mjs'

// Publish each page and its observations together. Keep JSON files for exports and refresh.
const pages={index:['feed'],research:['tracking','replay-scored','projects'],us:['us'],compute:['compute'],trade:['trade'],review:['review']}
const output=process.argv[2]||'public'
const plan=plans(...['feed','us','compute','quotes'].map(key=>JSON.parse(readFileSync(output+'/'+key+'.json','utf8'))))
assert.ok(plan.rows.length&&new Set(plan.rows.map(r=>r.id)).size===plan.rows.length)
writeFileSync(output+'/trade.json',JSON.stringify(plan))
const log=journal(output,plan,JSON.parse(readFileSync(output+'/quotes.json','utf8')))
const replay=JSON.parse(readFileSync('price-replay.json','utf8'))
writeFileSync(output+'/journal.json',JSON.stringify(log))
writeFileSync(output+'/review.json',JSON.stringify({...log,replay}))
const css=readFileSync('ledger.css','utf8')
for(const [name,keys] of Object.entries(pages)){
 const html=readFileSync(name+'.html','utf8').replace('<link rel="stylesheet" href="ledger.css">',()=>'<style>'+css+'</style>')
 assert.ok(html.includes(css))
 assert.equal(html.split('<script>').length,2)
 const data=keys.map(key=>{
  const v=JSON.parse(readFileSync(output+'/'+key+'.json','utf8').replace(/^\uFEFF/,''))
  if(name==='compute'||name==='us')assert.ok(v.groups&&v.at)
  else assert.ok(Array.isArray(v.rows))
  if(key==='tracking')assert.ok(v.asof&&v.at)
  if(key==='replay-scored')assert.ok(Number.isFinite(v.count))
  if(key==='tracking'||key==='replay-scored')assert.ok(v.rows.every(r=>typeof r.when==='string'&&typeof r.code==='string'&&Array.isArray(r.returns)))
  const json=JSON.stringify(v).replaceAll('<','\\u003c')
  assert.deepEqual(JSON.parse(json),v)
  return '<script type="application/json" id="data-'+key+'">'+json+'</script>'
 }).join('\n')
 // Use a function so dollar signs in external data cannot trigger replacement patterns.
 writeFileSync(output+'/'+name+'.html',html.replace('<script>',()=>data+'\n<script>'))
}