import {read,stamp,wait} from './market.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export const symbols='PLTR MMS TYL SYK BSX ISRG ABT RMD DXCM PODD MDT NVDA VRT ETN'.split(' ')
export function cutoff(now){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]))
 const d=new Date(p.year+'-'+p.month+'-'+p.day+'T00:00Z')
 if(+p.hour<18)d.setUTCDate(d.getUTCDate()-1)
 while([0,6].includes(d.getUTCDay()))d.setUTCDate(d.getUTCDate()-1)
 return d.toISOString().slice(0,10)
}
export function parse(x,symbol,end){
 assert.equal(x.data.symbol,symbol)
 const money=s=>Math.round(Number(String(s).replace(/[$,]/g,''))*100)
 const rows=x.data.tradesTable.rows.map(r=>{
  const [m,d,y]=r.date.split('/'),date=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  assert.equal(new Date(date).toISOString().slice(0,10),date)
  return [date,money(r.high),money(r.low),money(r.close)]
 }).filter(a=>a[0]<=end).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,21)
 assert.equal(rows.length,21)
 rows.forEach(([date,h,l,c],i)=>{
  assert.ok(Number.isSafeInteger(h)&&h>=c&&c>=l&&l>0)
  if(i)assert.ok(date<rows[i-1][0]&&Date.parse(rows[i-1][0])-Date.parse(date)<=5*864e5)
 })
 return rows
}
async function run(){
 const end=cutoff(new Date()),from=new Date(Date.parse(end)-60*864e5).toISOString().slice(0,10)
 const file='public/quotes.json',old=read(file,read('quote-seed.json',{})),groups={}
 for(const sym of [...symbols,'SPY']){
  const prev=old.groups?.[sym]
  if(prev?.rows?.[0][0]===end&&!prev.failed&&prev.at?.slice(0,10)===stamp.slice(0,10)){groups[sym]=prev;continue}
  const url='https://api.nasdaq.com/api/quote/'+sym+'/historical?assetclass='+(sym==='SPY'?'etf':'stocks')+'&limit=100&fromdate='+from
  try{
   const res=await fetch(url,{signal:AbortSignal.timeout(13500)})
   if(!res.ok)throw Error('HTTP '+res.status)
   const rows=parse(await res.json(),sym,end)
   assert.ok(!prev?.rows||rows[0][0]>=prev.rows[0][0])
   groups[sym]={rows,at:stamp,url,failed:false}
   console.log(sym,rows[0])
  }catch(e){
   groups[sym]={...prev,failed:true}
   console.log('::warning::'+sym+' quote not refreshed '+e.message.slice(0,60))
  }
  await wait(750)
 }
 writeFileSync(file,JSON.stringify({at:stamp,end,groups}))
}
if(process.argv.includes('--collect'))await run()