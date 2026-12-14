import {read,stamp,cutoff,cn,taiwanCalendar,taiwanPrices,assign,patch,missing,result,wait} from './market.mjs'
import {writeFileSync} from 'node:fs'
const out='public/tracking.json',f=read('public/feed.json')
const db=read(out,{rows:[],calendar:{A:{},T:{}},start:f.at}),log=[]
const market=r=>r.src==='tw'||r.src==='otc'?'T':'A'
const exists=new Set(db.rows.map(x=>x.id))
for(let r of f.rows){
 if(exists.has(r.id))continue
 const {id,code,name,title,tag,src,url,date,first,score}=r
 db.rows.push({id,code,name,title,tag,src,url,date,when:first,score})
}
const active=db.rows.filter(x=>!x.returns?.[3])
let ok={A:true,T:true}
try{
 const cal=await cn('CSI300')
 if(Object.keys(cal).length<100)throw Error('insufficient')
 Object.assign(db.calendar.A,cal)
}catch{ok.A=false;log.push('沪深 300 暂不可用')}
const from=active.filter(x=>market(x)==='T').map(x=>x.when.slice(0,7)).sort()[0]
if(from){
 const months=new Set([cutoff.slice(0,7)])
 const d=new Date(from+'-01')
 for(let i=0;i<15&&d.toISOString().slice(0,7)<=cutoff.slice(0,7);i++){
  const m=d.toISOString().slice(0,7)
  if(!Object.keys(db.calendar.T).some(k=>k.startsWith(m))||new Date(Date.parse(cutoff)-7*86400000).toISOString().slice(0,7)<=m)months.add(m)
  d.setUTCMonth(d.getUTCMonth()+1)
 }
 for(let m of months){
  try{
   const t=await taiwanCalendar(m)
   if(!Object.keys(t).length&&m<cutoff.slice(0,7))throw Error()
   Object.assign(db.calendar.T,t)
  }catch{ok.T=false;log.push(m+' 加权指数未更新')}
 }
}
for(let r of active){
 if(!ok[market(r)])continue
 try{assign(r,db.calendar[market(r)])}catch{log.push('交易日历有修订，冻结 '+r.code)}
}
const due=active.filter(missing),cnDue=new Map(),twDue=new Map()
for(let r of due){
 if(market(r)==='A'){
  if(!cnDue.has(r.code))cnDue.set(r.code,[])
  cnDue.get(r.code).push(r)
 }else{
  r.days.forEach((d,i)=>{
   if(!d||r.series[i]?.[0])return
   const k=r.src+':'+d
   if(!twDue.has(k))twDue.set(k,[])
   twDue.get(k).push(r)
  })
 }
}
const begin=Date.now()
for(let [k,records] of [...twDue,...cnDue].sort((a,b)=>(a[1][0].lastTry||'').localeCompare(b[1][0].lastTry||''))){
 if(Date.now()-begin>190000){log.push('其余行情下轮重试');break}
 for(let r of records)r.lastTry=stamp
 try{
  if(k.includes(':')){
   const [src,d]=k.split(':'),p=await taiwanPrices(src,d)
   for(let r of records)patch(r,{[d]:p[r.code]})
  }else{
   const p=await cn(k)
   for(let r of records)patch(r,p)
  }
 }catch{log.push(k+' 行情暂缺')}
 await wait(500)
}
for(const r of active)r.returns=[1,2,3,4].map(i=>result(r,i))
for(const k of ['A','T'])db.calendar[k]=Object.fromEntries(Object.entries(db.calendar[k]).sort().slice(-550))
db.at=stamp;db.errors=log.slice(0,8);db.gaps=db.rows.filter(missing).length
db.asof=Object.fromEntries(['A','T'].map(k=>[k,Object.keys(db.calendar[k]).sort().at(-1)||null]))
if(log.length)console.log('::warning::Pricing update incomplete, see tracking status')
console.log('tracking',db.at,db.rows.length,db.asof,db.gaps,db.errors)
writeFileSync(out,JSON.stringify(db))