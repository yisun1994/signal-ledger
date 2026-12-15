import {readFileSync,writeFileSync} from 'node:fs'
import {symbols} from './quotes.mjs'
import {levels} from './trade-rules.mjs'
import assert from 'node:assert/strict'
const dir=process.argv[2]||'.sample'
const price=s=>Math.round(Number(s.replace(/[$,]/g,''))*100)
function load(code){
 const x=JSON.parse(readFileSync(dir+'/hist-'+code+'.json')).data
 assert.equal(x.symbol,code)
 const rows=x.tradesTable.rows.map(r=>{
  const [m,d,y]=r.date.split('/')
  const row=[y+'-'+m+'-'+d,price(r.high),price(r.low),price(r.close),price(r.open)]
  const [,h,l,c,o]=row
  assert(l>0&&h>=c&&l<=c&&h>=o&&l<=o,code+row[0])
  return row
 }).reverse()
 assert.equal(rows.at(-1)[0],'2026-12-14')
 assert(rows.every(([date],i)=>!i||date>rows[i-1][0]))
 return rows
}
const spy=load('SPY'),dates=spy.map(r=>r[0])
const trades=[],skipped=[]
for(const code of symbols){
 const a=load(code)
 assert.deepEqual(a.map(r=>r[0]),dates)
 for(let i=20;i+20<a.length;i++){
  if(a[i][0]<'2025-01-01')continue
  const p=levels({rows:a.slice(i-20,i+1).reverse()})
  if(p.close<=p.high||p.close>p.limit)continue
  const entry=a[i+1][4]
  if(entry<=p.high||entry>p.limit){skipped.push([code,p.day]);continue}
  let floor=p.low,end=i+20,reason='到期'
  for(let j=i+1;j<i+20;j++){
   floor=Math.max(floor,Math.min(...a.slice(j-10,j).map(v=>v[2])))
   if(a[j][3]<floor){end=j+1;reason='破位';break}
  }
  const col=reason==='破位'?4:3
  trades.push({code,signal:p.day,start:a[i+1][0],end:a[end][0],days:end-i,entry,exit:a[end][col],base:spy[i+1][4],last:spy[end][col],reason,high:p.high,limit:p.limit,floor})
  i=end-1
 }
}
const out={start:'2025-01-01',lastSignal:dates.at(-21),end:dates.at(-1),universe:symbols,trades,skipped}
console.log(trades.length,skipped.length,out.lastSignal)
for(const code of ['all',...symbols]){
 const list=trades.filter(v=>code==='all'||code===v.code),n=list.length
 const avg=f=>list.reduce((s,t)=>s+f(t),0)/n
 console.log(code,n,avg(t=>100*(t.exit/t.entry-1)-.2).toFixed(2),avg(t=>100*(t.exit/t.entry-t.last/t.base)-.2).toFixed(2))
}
writeFileSync('price-replay.json',JSON.stringify(out))