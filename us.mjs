import {stamp,day,read,wait} from './market.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const output='public/us.json'
const old=read(output,read('us-seed.json',{}))
const data={at:stamp,groups:{},history:old.history||[]}
const date=(s,d)=>new Date(Date.parse(s)+d*86400000).toISOString().slice(0,10)
const month=(s,n)=>{let t=new Date(s.slice(0,7)+'-01');t.setUTCMonth(t.getUTCMonth()+n);return t.toISOString().slice(0,10)}
const ranges=(lag,n)=>[0,-12].map(y=>{let m=month(date(day,-lag),y);return [month(m,-n),date(m,-1)]})
const inPeriod=(d,r)=>r[0]<=d&&d<=r[1]
async function get(url,body,text=false){
 const r=await fetch(url,{signal:AbortSignal.timeout(60000),...(body?{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}:{})})
 if(!r.ok)throw Error('HTTP '+r.status)
 return text?r.text():r.json()
}
async function collect(name,fn,marketDay=false){
 const prior=old.groups?.[name]
 if(prior?.at?.slice(0,10)===day&&!prior.failed&&!process.env.US_FORCE&&!marketDay){data.groups[name]=prior;return}
 try{
 const payload=await fn()
 data.groups[name]={...payload,at:stamp,failed:false}
 console.log(name,'ok')
 }catch(e){data.groups[name]={...prior,failed:true};console.log('::warning::'+name+' unavailable: '+e.message.slice(0,110))}
}
const names={
 PLTR:['PALANTIR','HNN4F9JZWDY8','FSY4LVSBGWB7'],
 MMS:['MAXIMUS FEDERAL','TREKW6J3QSF5','RYMXZHTX4WP3'],
 TYL:['TYLER TECHNOLOGIES','M23WHK6U2RJ3','GKHLE5VNFMZ3']
}
const total=arr=>arr.reduce((s,n)=>s+n,0)
const cents=x=>Math.round(x*100)
const short=x=>String(x).replace(/\s+/g,' ').trim().slice(0,160)
async function spending(symbol){
 const [q,...ueis]=names[symbol],periods=ranges(35,3)
 const filters={time_period:periods.map(([start_date,end_date])=>({start_date,end_date})),award_type_codes:['A','B','C','D'],recipient_search_text:[q]}
 const api='https://api.usaspending.gov/api/v2/search/'
 let raw=[]
 for(let page=1;page<=8;page++){
 const x=await get(api+'spending_by_transaction/',{filters,fields:['Award ID','Recipient Name','Recipient UEI','Action Date','Transaction Amount','Awarding Agency','Awarding Sub Agency','generated_internal_id'],limit:100,page,sort:'Transaction Amount',order:'desc'})
 raw.push(...x.results)
 if(!x.page_metadata.hasNext)break
 if(page===8)throw Error('too many records')
 await wait(440)
 }
 assert.ok(raw.length)
 const check=await get(api+'spending_over_time/',{group:'month',filters})
 for(let i=0;i<2;i++){
 const value=total(raw.filter(x=>inPeriod(x['Action Date'],periods[i])).map(x=>cents(x['Transaction Amount'])))
 const expected=total((i===0?check.results.slice(-3):check.results.slice(0,3)).map(x=>cents(x.aggregated_amount)))
 assert.ok(Math.abs(value-expected)<=3,'amount discrepancy')
 }
 const tx=raw.filter(a=>ueis.includes(a['Recipient UEI'])&&a['Awarding Agency']&&!/Department of (Defense|War)|Defense Department/i.test(a['Awarding Agency']))
 const stats=periods.map(range=>{
 const list=tx.filter(x=>inPeriod(x['Action Date'],range))
 const awards={}
 for(const a of list){
 const id=a.generated_internal_id
 assert.ok(/^CONT_AWD_/.test(id))
 awards[id]??={id,agency:short(a['Awarding Agency']),name:short(a['Recipient Name']),net:0}
 awards[id].net+=cents(a['Transaction Amount'])
 }
 const all=Object.values(awards).sort((a,b)=>b.net-a.net)
 const net=total(all.map(x=>x.net)),top=Math.max(0,all[0]?.net||0)
 return {net,remaining:net-top,count:list.length,positive:all.filter(r=>r.net>0).length,agencies:new Set(all.filter(r=>r.net>0).map(x=>x.agency)).size,awards:all.filter(r=>r.net!==0)}
 })
 return {symbol,ueis,periods,stats}
}
async function med(){
 const periods=ranges(7,6)
 const url='https://api.fda.gov/device/510k.json?search=decision_date:['+periods[1][0].replaceAll('-','')+'+TO+'+periods[0][1].replaceAll('-','')+']+AND+decision_code:SESE+AND+(applicant:medtronic+OR+applicant:stryker+OR+applicant:%22Intuitive+Surgical%22+OR+applicant:Abbott+OR+applicant:ResMed+OR+applicant:%22Boston+Scientific%22+OR+applicant:Insulet+OR+applicant:Dexcom)&limit=1000'
 const x=await get(url)
 assert.ok(x.meta.results.total===x.results.length&&x.results.length>=50&&x.meta.last_updated>=periods[0][1])
 const companies={SYK:'STRYKER',BSX:'BOSTON SCIENTIFIC',ISRG:'INTUITIVE SURGICAL',ABT:'ABBOTT',RMD:'RESMED',DXCM:'DEXCOM',PODD:'INSULET',MDT:'MEDTRONIC'}
 const rows=Object.entries(companies).map(([symbol,term])=>{
 let a=x.results.filter(v=>v.applicant.toUpperCase().includes(term)&&!(symbol==='MDT'&&/minimed/i.test(v.applicant)))
 const stats=periods.map(range=>{
 let records=[...new Map(a.filter(v=>inPeriod(v.decision_date,range)&&/^K\d+$/.test(v.k_number)).map(v=>[v.k_number,{key:v.k_number,date:v.decision_date,applicant:short(v.applicant),name:short(v.device_name),code:v.product_code}])).values()].sort((a,b)=>b.date.localeCompare(a.date))
 return {count:records.length,codes:new Set(records.map(r=>r.code).filter(Boolean)).size,records}
 })
 return {symbol,stats}
 })
 return {periods,rows,updated:x.meta.last_updated,url}
}
async function air(){
 const base='https://www.tsa.gov/travel/passenger-volumes'
 let days={}
 function parse(s){
 for(const m of s.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/ig)){
 const t=m[1].replace(/<[^>]+>/g,' ').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+([\d,]+)/)
 if(t)days[t[3]+'-'+t[1].padStart(2,'0')+'-'+t[2].padStart(2,'0')]=Number(t[4].replaceAll(',',''))
 }}
 parse(await get(base,null,true))
 const end=Object.keys(days).sort().at(-1)
 assert.ok(end&&end<=day&&end>=date(day,-16))
 for(let yr=Number(end.slice(0,4))-1;yr>=Number(date(end,-420).slice(0,4));yr--)parse(await get(base+'/'+yr,null,true))
 const windows=[7,28,56].map(n=>{
 const sum=(offset,len)=>{let vals=Array.from({length:len},(_,i)=>days[date(end,-offset-i)]);assert.ok(vals.every(v=>v>0));return total(vals)}
 return {n,now:sum(0,n),prior:sum(364,n),start:date(end,1-n),previous:date(end,-364)}
 })
 return {end,windows}
}
await Promise.all([collect('air',air,true),collect('med',med),...Object.keys(names).map(k=>collect(k,()=>spending(k)))])
const summary=Object.fromEntries(Object.entries(data.groups).map(([k,g])=>[k,g.at||null]))
data.history=data.history.filter(r=>r.date!==day).slice(-89)
data.history.push({date:day,sources:summary})
if(!Object.values(data.groups).some(x=>x.at))throw Error('no US sources')
writeFileSync(output,JSON.stringify(data))