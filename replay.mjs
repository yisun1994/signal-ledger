import {cn,assign,patch,read,wait,missing,result} from './market.mjs'
import {writeFileSync} from 'node:fs'
const sample=read('replay.json')
const data=[],cal=await cn('CSI300')
if(Object.keys(cal).sort()[0]>='2026-07-01')throw Error('history not covered')
for(const x of sample.selected.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){
 if(data.some(y=>y.code===x.code&&x.date.slice(0,10)===y.when.slice(0,10)))continue
 const r={...x,when:x.date,src:'cn'}
 assign(r,cal)
 data.push(r)
}
let done=read('replay-scored.json',{}).rows||[]
for(const r of data){
 let old=done.find(x=>x.id===r.id)
 if(old&&!missing(old)&&old.series?.[4]){Object.assign(r,old);continue}
 try{patch(r,await cn(r.code))}catch(e){console.log(r.code,e.message)}
 if(missing(r))console.log('missing',r.code)
 await wait(540)
}
let rows=data.map(r=>({...r,returns:[1,2,3,4].map(i=>result(r,i))}))
console.log(rows.length,rows.filter(r=>r.returns[3]).length)
writeFileSync('replay-scored.json',JSON.stringify({count:sample.count,matched:sample.selected.length,rows}))