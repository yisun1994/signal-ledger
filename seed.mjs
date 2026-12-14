import {classify} from './rules.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const firms=JSON.parse(gunzipSync(readFileSync('firms.json.gz')))
const seen=new Set(),selected=[]
let count
for(let n=1;n===1||seen.size<count;n++){
 if(n>50)throw Error('pagination')
 const u='https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=100&page_index='+n+'&ann_type=A&client_source=web&f_node=5&begin_time=2026-07-01&end_time=2026-07-14'
 const r=(await(await fetch(u,{signal:AbortSignal.timeout(20000)})).json()).data
 count=r.total_hits
 if(!r.list.length)throw Error('empty')
 for(const a of r.list){
  if(seen.has(a.art_code))continue
  seen.add(a.art_code)
  let m=classify(a,firms)
  if(m&&m.date>='2026-07-01'&&m.date<'2026-07-15')selected.push(m)
 }
 await new Promise(r=>setTimeout(r,420))
}
const sample={start:'2026-07-01',end:'2026-07-14',count,selected}
console.log(count,selected.length,selected[0],selected.at(-1))
writeFileSync('replay.json',JSON.stringify(sample))
