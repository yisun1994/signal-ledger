import {read,stamp,day,wait} from './market.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const path='public/compute.json',seed=read('compute-seed.json',{groups:{},history:[]}),before=read(path,seed),groups={},local=process.argv.includes('--fixtures')
function restoreCash(prev,source){
 if(!prev||prev.cash!==undefined||!source?.cash)return
 if(prev.id===source.id&&prev.inventory?.accn===source.inventory.accn&&prev.inventory.end===source.cash.end&&prev.inventory.val===source.inventory.val)
  prev.cash={...source.cash,sourceAt:source.at}
}
for(const key of ['vertiv','proc','eaton'])restoreCash(before.groups[key],seed.groups[key])
async function get(key,url,html=false){
 let s
 if(local)s=readFileSync('../ai-'+key,'utf8')
 else{
 const r=await fetch(url,{signal:AbortSignal.timeout(28000),headers:url.includes('sec.gov/')?{'User-Agent':process.env.SEC_USER_AGENT||'SignalLedger public research (github.com/yisun1994/signal-ledger)'}:{}})
 if(!r.ok)throw Error('HTTP '+r.status)
 s=await r.text()
 }
 return html?s:JSON.parse(s)
}
const plain=s=>s.replace(/<script[\s\S]*?<\/script>/ig,'').replace(/<style[\s\S]*?<\/style>/ig,'').replace(/<[^>]*>/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&nbsp;|\s+/g,' ').replace(/\s+/g,' ')
const trim=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,140)
async function collect(k,fn,fast=false){
 const prev=before.groups[k]
 if(!fast&&!local&&prev?.attempt?.startsWith(day)&&prev.error==='HTTP 403'){groups[k]=prev;return}
 const needsCash=['proc','vertiv','eaton'].includes(k)&&prev?.cash===undefined
 if(prev?.at?.startsWith(day)&&!fast&&!prev.failed&&!local&&!needsCash){groups[k]=prev;return}
 if(k==='spot'&&prev?.error==='HTTP 403'){groups[k]=prev;return}
 try{const v=await fn();groups[k]={...v,at:stamp,failed:false};console.log(k,'OK')}
 catch(e){const error=/^HTTP \d+$/.test(e.message)?e.message:'数据暂不可用';groups[k]={...prev,failed:true,error,attempt:stamp};console.log('::warning::'+k+' '+error)}
}
async function price(key,url){
 const s=plain(await get(key,url,true)),out={}
 if(key==='runpod'){
 const a=s.slice(s.indexOf('GPU Per hour Per second'))
 for(const m of a.matchAll(/(B300|B200|H200|H100 SXM|H100 PCIe|H100 NVL|A100 SXM|A100 PCIe) \d+ GB (?:HBM3e|VRAM) \d+ GB RAM \d+ vCPUs \$ ([\d.]+) \/hr/g))out[m[1]]=Number(m[2])
 }else{
 for(const m of s.matchAll(/NVIDIA HGX (B300|B200|H200|H100) \d+ \d+ from \$[\d.]+ \$([\d.]+)/g))out[m[1]]=Number(m[2])
 }
 assert.ok(Object.keys(out).length>=3&&Object.values(out).every(x=>x>0))
 return {url,prices:out}
}
async function akash(){
 const url='https://console-api.akash.network/v1/gpu'
 const a=(await get('akgpu',url)).gpus
 const rows=a.details.nvidia.filter(r=>/^(b300|b200|h200|h100|a100|rtx4090|rtx5090|v100)$/.test(r.model)).map(r=>({name:[r.model.toUpperCase(),r.ram,r.interface].join(' '),qty:r.allocatable,used:r.allocated})).sort((a,b)=>b.qty-a.qty)
 assert.ok(rows.length&&rows.every(x=>x.qty>=x.used&&x.used>=0))
 return {url,rows,qty:a.total.allocatable,used:a.total.allocated}
}
async function spot(){
 if(local)throw Error('HTTP 403')
 const end=Date.parse(day),iso=n=>new Date(n).toISOString().slice(0,19)+'Z'
 const q=new URLSearchParams({'filters.startTime':iso(end-14*864e5),'filters.endTime':iso(end),'aggregation.granularity':'GRANULARITY_HOUR_1','aggregation.method':'METHOD_AVG_PRICE'})
 const url='https://api.nebius.cloud/billing/v1alpha1/spot-price/list-series?'+q
 const data=await get('nebhist',url),rows=[]
 for(const a of data.items){
 if(a.currency?.toLowerCase()!=='usd'||a.unitTitle!=='GPU hour')continue
 const means=[0,1].map(i=>a.points.filter(p=>Date.parse(p.timestamp)<=end-7*i*864e5&&Date.parse(p.timestamp)>end-7*(i+1)*864e5).map(p=>Number(p.value)))
 if(means.every(v=>v.length===168&&v.every(x=>x>0)))rows.push({sku:a.skuId,name:trim(a.computeInstance.platform),region:trim(a.region),values:means.map(v=>v.reduce((t,x)=>t+x,0)/168)})
 }
 assert.ok(rows.length&&!data.nextPageToken)
 return {url,rows,until:day}
}
async function buildings(){
 const source='https://gisweb.pwcva.gov/arcgis/rest/services/Planning/Build_Out_Analysis/MapServer/9'
 const x=await get('build',source+'/query?where=1%3D1&outFields=BuildingStatus,PermitStatus,GFA,OCCDate,LastEditDate,ApprovedGFA,PermittedGFA&returnGeometry=false&f=json')
 assert.ok(!x.exceededTransferLimit&&x.features.length>20)
 const rows=x.features.map(x=>x.attributes)
 const stats=[...new Set(rows.map(r=>r.BuildingStatus))].map(name=>{
 const a=rows.filter(r=>r.BuildingStatus===name)
 return {name,count:a.length,issued:a.filter(r=>r.PermitStatus==='Issued').length,area:a.reduce((s,r)=>s+(r.GFA>0?r.GFA:0),0),known:a.filter(r=>r.GFA>0).length}
 })
 assert.ok(stats.some(r=>r.name==='Completed'))
 return {stats,source,last:new Date(Math.max(...rows.map(r=>r.LastEditDate))).toISOString().slice(0,10)}
}
const jobs={crjob:['CRWV','https://boards-api.greenhouse.io/v1/boards/coreweave/jobs'],nebjob:['NBIS','https://boards-api.greenhouse.io/v1/boards/nebius/jobs'],lambda:['Lambda','https://api.ashbyhq.com/posting-api/job-board/lambda'],crusoe:['Crusoe','https://api.ashbyhq.com/posting-api/job-board/crusoe']}
async function hiring(k){
 const [ticker,url]=jobs[k],entries=(await get(k,url)).jobs.filter(r=>r.isListed!==false)
 const pool=new Map()
 for(const r of entries){
 const key=r.internal_job_id||r.id
 if(!key||pool.has(key))continue
 pool.set(key,{title:trim(r.title),url:r.absolute_url||r.jobUrl})
 }
 const physical=[...pool].filter(([id,v])=>/data[ -]?cent(?:er|re)|critical facilit|electrical|commissioning|power delivery|substation|mechanical engineer|liquid cooling/i.test(v.title))
 assert.ok(pool.size>=10)
 return {ticker,url,total:pool.size,physical:physical.length,posts:physical.map(([id,v])=>({id,...v}))}
}
const companies={msft:'789019',goog:'1652044',amzn:'1018724',meta:'1326801',crwv:'1769628',oracle:'1341439',vertiv:'1674101',eaton:'1551182',proc:'1045810'}
const filings={aep:'4904',etn:'1551182',vrt:'1674101'}
const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5)
function quarters(arr){
 const periods=new Map()
 for(const row of arr.filter(v=>/^10-[QK](\/A)?$/.test(v.form)&&v.start&&v.end&&v.filed<=day).sort((a,b)=>a.filed.localeCompare(b.filed)))periods.set(row.start+'/'+row.end,row)
 const q=new Map()
 for(const a of periods.values()){
 if(!Number.isFinite(a.val))continue
 const length=diff(a.end,a.start)+1
 if(length>=80&&length<=100)q.set(a.end,{end:a.end,val:a.val,accn:a.accn,filed:a.filed})
 }
 for(const a of periods.values()){
 if(q.has(a.end)||diff(a.end,a.start)<162)continue
 const b=[...periods.values()].find(v=>v.start===a.start&&diff(a.end,v.end)>=80&&diff(a.end,v.end)<=100)
 if(b&&a.val>b.val)q.set(a.end,{end:a.end,val:a.val-b.val,accn:a.accn,minus:b.accn,filed:a.filed})
 }
 const all=[...q.values()].sort((a,b)=>b.end.localeCompare(a.end))
 return all.slice(0,6).map(v=>({...v,year:all.find(x=>Math.abs(diff(v.end,x.end)-365)<12)?.val||null}))
}
async function facts(key){
 const id=companies[key],url='https://data.sec.gov/api/xbrl/companyfacts/CIK'+id.padStart(10,'0')+'.json'
 const data=await get(key,url),facts=data.facts['us-gaap']
 assert.equal(+data.cik,+id)
 const tag=key==='amzn'?'PaymentsToAcquireProductiveAssets':'PaymentsToAcquirePropertyPlantAndEquipment'
 const rows=quarters(facts[tag]?.units.USD||[])
 const ticker=({oracle:'ORCL',vertiv:'VRT',eaton:'ETN',proc:'NVDA'})[key]||key.toUpperCase()
 function point(name){
 const a=facts[name]?.units.USD.filter(v=>/^10-[QK]/.test(v.form)&&v.filed<=day).sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed))
 if(!a?.length)return null
 const v=a[0]
 return {end:v.end,val:v.val,accn:v.accn,year:a.find(x=>Math.abs(diff(v.end,x.end)-365)<12)?.val||null}
 }
 const inventory=point('InventoryNet')
 if(['eaton','vertiv','proc'].includes(key))assert.ok(inventory?.year)
 else assert.ok(rows.length>=4&&rows[0].val>0)
 const revenue=quarters(facts[key==='proc'?'Revenues':'RevenueFromContractWithCustomerExcludingAssessedTax']?.units.USD||[]).find(v=>v.end===inventory?.end)
 const parts=['RawMaterials','WorkInProcess','FinishedGoods'].map(p=>[point('Inventory'+p+'NetOfReserves'),point('Inventory'+p)].find(x=>x&&x.end===inventory?.end)||null)
 let cash=null
 if(['proc','vertiv','eaton'].includes(key)){
  const tags=['IncreaseDecreaseInInventories','IncreaseDecreaseInAccountsReceivable','IncreaseDecreaseInAccountsPayable','IncreaseDecreaseInContractWithCustomerLiability','NetCashProvidedByUsedInOperatingActivities']
  const factsFor=tag=>(facts[tag]?.units?.USD||[]).filter(v=>v.accn===inventory.accn&&v.start&&Number.isFinite(v.val))
  const periods=factsFor(tags[4]),current=periods.filter(x=>x.end===inventory.end).sort((a,b)=>a.start.localeCompare(b.start))[0]
  if(current){
   const prior=periods.find(x=>Math.abs(diff(current.end,x.end)-365)<12&&Math.abs(diff(current.start,x.start)-365)<12)
   const values=p=>tags.map((tag,i)=>{
    const item=p&&factsFor(tag).find(v=>v.start===p.start&&v.end===p.end)
    return item?item.val*(i<2?-1:1):null
   })
   cash={start:current.start,end:current.end,now:values(current),prior:values(prior)}
  }
 }
 return {ticker,id,url,tag,rows,inventory,revenue,parts,cash,rpo:point('RevenueRemainingPerformanceObligation')}
}
async function release(k){
 const cik=filings[k],url='https://data.sec.gov/submissions/CIK'+cik.padStart(10,'0')+'.json'
 const x=(await get(k+'sub',url)).filings.recent
 const i=x.form.findIndex((v,i)=>v==='8-K'&&x.items[i].includes('2.02'))
 assert.ok(i>=0)
 const base='https://www.sec.gov/Archives/edgar/data/'+cik+'/'+x.accessionNumber[i].replaceAll('-','')+'/'
 if(!local&&before.groups[k]?.filed===x.filingDate[i]&&before.groups[k].url?.startsWith(base))return {url:before.groups[k].url,filed:x.filingDate[i],metrics:before.groups[k].metrics}
 const html=await get(k+'8-K',base+x.primaryDocument[i],true)
 const target=[...html.matchAll(/href="([^"]+\.htm)"/gi)].map(v=>v[1]).find(v=>/99/.test(v))
 assert.ok(target)
 const doc=new URL(target,base).href
 assert.ok(doc.startsWith(base))
 const text=plain(await get(k+'earn',doc,true))
 let metrics={}
 if(k==='aep'){
 const a=text.match(/With ([\d.]+) gigawatts \(GW\) of new load commitments signed during the ([a-z]+) quarter.{1,95}?to ([\d.]+) GW by (20\d\d)/i)
 assert.ok(a&&/electric service agreements or letters of agreement/i.test(text))
 metrics={added:+a[1],goal:+a[3],year:+a[4]}
 }else if(k==='etn'){
 const a=text.match(/total backlog growth of ([\d.]+)% in Electrical/i),b=text.match(/book-to-bill ratio for the Electrical businesses [^.]{0,55}?at ([\d.]*\d)/i)
 assert.ok(a&&b);metrics={backlog:+a[1],ratio:+b[1]}
 }else{
 const a=text.match(/net sales of \$[\d,]+ million, an increase of \$[\d,]+ million, or ([\d.]+)%, compared to [a-z]+ quarter [\d]+, reflecting ([\d.]+)% organic sales growth/i)
 assert.ok(a);metrics={growth:+a[1],organic:+a[2]}
 }
 return {url:doc,filed:x.filingDate[i],metrics}
}
async function sec(){
 for(const k of Object.keys(companies)){await collect(k,()=>facts(k));if(!local)await wait(490)}
 for(const k of Object.keys(filings)){await collect(k,()=>release(k));if(!local)await wait(490)}
}
async function fast(){
 const tasks=[['runpod',()=>price('runpod','https://www.runpod.io/pricing')],['nebius',()=>price('nebius','https://nebius.com/prices')],['akgpu',akash],['spot',spot],['build',buildings],...Object.keys(jobs).map(k=>[k,()=>hiring(k)])]
 await Promise.all([1,2,3].map(async()=>{while(tasks.length){const [key,f]=tasks.shift();await collect(key,f,true)}}))
}
await Promise.all([sec(),fast()])
const snapshot={at:stamp,values:{}},v=snapshot.values
for(const [k,x] of Object.entries(groups)){
 if(!x.at||x.failed)continue
 if(x.prices)for(const [key,price] of Object.entries(x.prices))v[k+' '+key]=price
 if(x.posts)v[k]=x.physical
 if(k==='akgpu')for(const r of x.rows){v[r.name+' qty']=r.qty;v[r.name+' used']=r.used}
 if(k==='build')for(const r of x.stats)v[r.name]=r.count
}
const history=before.history.filter(x=>x.at.slice(0,10)!==day).slice(-89)
if(before.history.at(-1)?.at.startsWith(day))snapshot.values={...before.history.at(-1).values,...snapshot.values}
history.push(snapshot)
const payload={at:stamp,groups,history}
writeFileSync(path,JSON.stringify(payload))