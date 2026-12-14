import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {directory} from './directory.mjs'
const now=new Date(),stamp=new Date(+now+28800000).toISOString().slice(0,16).replace('T',' '),today=stamp.slice(0,10)
const read=(f,d)=>existsSync(f)?JSON.parse(readFileSync(f,'utf8').replace(/^\uFEFF/,'')):d
const local=process.argv.includes('--tenders-only')
const path=local?'local-state.json':'public/feed.json', old=read(path,{rows:[],sources:{},history:[]})
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const sources={},events=new Map(old.rows.map(x=>[x.id,x]))
const clean=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,200)
const round=n=>Math.round(n*10)/10
const days=(a,b)=>(Date.parse(a.slice(0,10))-Date.parse(b.slice(0,10)))/86400000
const file='firms.json.gz'
let firms=existsSync(file)?JSON.parse(gunzipSync(readFileSync(file))):read('directory.json',null)
const fy=Number(today.slice(0,4))-(today.slice(5,7)>='05'?1:2)
if(!firms||fy>firms.year||(today.endsWith('-01')&&stamp.slice(11,13)==='08')){
 try{firms=await directory(fy)}catch(e){console.error('directory',e.message);if(!firms)throw e}
}
writeFileSync(file,gzipSync(JSON.stringify(firms)))
const lookup=new Map(Object.entries(firms.map).map(([code,[,name]])=>[name,code]))
if(firms.map['601789']?.[0]==='宁波建工')lookup.set('宁波市政工程建设集团股份有限公司','601789')
async function load(url,opt={},html=false){
 let err;
 for(let n=0;n<2;n++){
  try{
   const res=await fetch(url,{...opt,signal:AbortSignal.timeout(15000)})
   if(!res.ok)throw Error('HTTP '+res.status)
   const t=await res.text()
   return html?t:JSON.parse(t.replace(/^\uFEFF/,''))
  }catch(e){err=e;if(/403|429/.test(e.message))break;await wait(1200)}
 }
 throw err
}
function add(src,row){
 if(!row.id||!row.date||isNaN(Date.parse(row.date.slice(0,10)))||days(row.date,today)>1||!row.name||!row.url.startsWith('https://'))throw Error('invalid record')
 const prev=events.get(row.id)
 events.set(row.id,{...row,src,first:prev?.first||stamp})
}
async function source(id,fn){
 try{
 const r=await fn(id)
 if(!r.scanned)throw Error('empty response')
 sources[id]={...r,ok:true,at:stamp}
 console.log(id,JSON.stringify(r))
 }catch(e){
 console.warn(id,e.message.slice(0,130))
 sources[id]={...old.sources[id],local:false,ok:false,error:(/HTTP \d+/.exec(e.message)||[])[0]||'连接或格式异常'}
 }
}
const tenderBase='https://ggzy.zj.gov.cn'
async function tender(src){
 let seen=new Set(),failed=0,reused=0,latest='',hits=0
 const prior=old.checked||{}
 const checked={}
 for(let p=0;p<4;p++){
 const q={pn:p*16,rn:16,fields:'title',cnum:'001',sort:'{"webdate":"0"}',cl:200,condition:[{fieldName:'categorynum',isLike:true,likeType:2,equal:'002001004'}],isBusiness:'1'}
 const res=await load(tenderBase+'/inteligentsearch/rest/esinteligentsearch/getFullTextDataNew',{method:'POST',body:JSON.stringify(q),headers:{'Content-Type':'application/json;charset=utf-8'}})
 if(!res.result?.records?.length)throw Error('empty list')
 for(let a of res.result.records){
  if(!/^\/jyxxgk\/002001\/002001004\/\d{8}\/[a-f0-9-]+\.html$/i.test(a.linkurl)||seen.has(a.infoid))continue
  seen.add(a.infoid)
  const url=tenderBase+a.linkurl, date=a.webdate.slice(0,16)
  if(date>latest)latest=date
  if(prior[a.infoid]===a.webdate&&old.at?.slice(0,10)===today&&old.sources[src]?.ok){
   checked[a.infoid]=a.webdate;reused++;hits+=old.rows.filter(v=>v.url===url).length;continue
  }
  await wait(550)
  try{
   let raw=(await load(url,{},true)).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
   if(!raw.includes('个人业绩'))throw Error('layout')
   const seg=raw.split('个人业绩')[1].split(/序号|被否决|其他招标文件|公示起止/)[0]
   const end=raw.match(/公示起止日期[:：]\s*\d{4}-\d\d-\d\d至(\d{4}-\d\d-\d\d)/)?.[1]||''
   const quotes=[...seg.matchAll(/(?:^|\s)([^\s]+)\s+([0-9,.]+)元/g)]
   if(!quotes.length&&seg.includes('元'))throw Error('quotes')
   const keep=new Set()
   for(let [,group,value] of quotes){
    const names=group.split(/[;；]/), amount=Number(value.replaceAll(',',''))
    for(let unit of names){
     let code=lookup.get(unit)
     if(!code||!amount)continue
     const [name,formal,base,sector]=firms.map[code]
     const joint=names.length>1, sub=formal!==unit, ratio=joint||base<=0?null:Math.round(10000*amount/base)/100
     const score=24+(sub?6:2)+(joint?14:21)+(ratio===null?0:ratio>=20?25:ratio>=10?20:ratio>=5?15:ratio>=1?10:5)+(joint?5:quotes.length===1?17:9)
     const id='zj-'+a.infoid+'-'+code
     keep.add(id);hits++
     add(src,{id,name,code,sector,date,url,score,amount,joint,sub,unit,base,year:firms.year,ratio,end,n:quotes.length,title:clean(a.title.split('[')[0].replace(/中标候选人公示$/,'')),tag:joint?'联合体候选':'候选公示'})
    }
   }
   for(let [k,v] of events)if(v.url===url&&!keep.has(k))events.delete(k)
   checked[a.infoid]=a.webdate
  }catch(e){failed++;if(failed>=6&&failed>=seen.size/2)throw Error('detail unavailable')}
 }
 }
 if(!seen.size||failed===seen.size)throw Error('no valid pages')
 old.checked=checked
 return {scanned:seen.size,latest,hits,failed,reused}
}
async function notices(src){
 const ids=new Set();let latest='',hits=0
 for(let n=1;n<=6;n++){
 let u='https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=100&page_index='+n+'&ann_type=A&client_source=web&f_node=5'
 let rows=(await load(u)).data?.list
 if(!rows?.length)throw Error('empty response')
 for(let a of rows){
  if(!/^AN\d+$/.test(a.art_code)||ids.has(a.art_code))continue
  ids.add(a.art_code)
  let date=a.display_time.slice(0,16),title=clean(a.title),code=a.codes.find(x=>firms.map[x.stock_code])?.stock_code
  if(date>latest)latest=date
  if(!code||/游戏|电竞|募集资金|理财|信贷|租赁|担保/.test(title))continue
  let cls=[[/终止|解除|违约|取消中标|流标|暂停履行/,'风险变化',65],[/预中标|中标候选人/,'预中标',52],[/中标|中选|成交通知书/,'中标公告',56],[/定点通知|项目定点|获得定点/,'定点通知',53],[/扩产|扩建|新建产能|投资建设|开工(?!物料)|投产/,'产能变化',48],[/重大合同|销售合同|采购合同|签订.{0,10}合同|订单/,'合同动态',45]].find(x=>x[0].test(title))
  if(!cls||cls[1]==='风险变化'&&!/项目|合同|订单|中标|合作协议/.test(title))continue
  const [name,,,sector]=firms.map[code]
  add(src,{id:a.art_code,code,name,sector,date,tag:cls[1],score:cls[2],title:title.replace(/^[^:：]+[:：]/,''),url:'https://pdf.dfcfw.com/pdf/H2_'+a.art_code+'_1.pdf'});hits++
 }
 await wait(400)
 }
 return {scanned:ids.size,latest,hits}
}
async function monthly(src){
 const url=src==='tw'?'https://openapi.twse.com.tw/v1/opendata/t187ap05_L':'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O'
 const list=await load(url)
 if(!Array.isArray(list)||list.length<100)throw Error('incomplete')
 const basket=[];let latest='',scanned=0
 for(let a of list){
  const t=a.資料年月,code=a.公司代號,name=clean(a.公司名稱),sector=clean(a.產業別)
  if(!/^\d{5}$/.test(t)||!/^\d{4}$/.test(code)||!/電子|半導體|光電|電腦|通信|電機|電器|化學|航運|汽車|鋼鐵|綠能|生技醫療/.test(sector)||/遊戲|電競/.test(a.備註))continue
  let date=(1911+Number(t.slice(0,3)))+'-'+t.slice(3)+'-01'
  if(latest<date)latest=date
  const [sales,last,prior,ytd,pytd]=['營業收入-當月營收','營業收入-上月營收','營業收入-去年當月營收','累計營業收入-當月累計營收','累計營業收入-去年累計營收'].map(k=>Number(a[k]))
  if(![sales,last,prior,ytd,pytd].every(x=>isFinite(x)&&x>0))continue
  scanned++
  let yoy=round((sales/prior-1)*100),mom=round((sales/last-1)*100)
  const base=pytd>prior&&ytd>sales&&t.slice(3)!=='01'?round(((ytd-sales)/(pytd-prior)-1)*100):null
  const delta=base===null?null:round(yoy-base)
  if(sales<300000||prior<100000||Math.abs(yoy)<25||Math.abs(mom)<5||mom*yoy<=0||delta!==null&&(Math.abs(delta)<15||delta*yoy<=0))continue
  const score=35+Math.min(20,Math.floor(Math.abs(delta??0)/5))+Math.min(12,Math.floor(Math.abs(mom)/3))+(sales>1000000?5:0)
  basket.push({id:src+code+t,code,name,date,sector,yoy,mom,base,delta,sales,last,prior,score,tag:yoy>0?'营收上行':'营收回落',title:clean(a.備註).replace(/^[-—]$/,'')||'当月营收同比和环比同向变化',url})
 }
 if(scanned<150)throw Error('unexpected report format')
 const top=basket.sort((a,b)=>b.score-a.score||b.sales-a.sales).slice(0,35)
 for(let [id,v] of events)if(v.src===src&&v.date===latest&&!top.some(a=>a.id===id))events.delete(id)
 top.forEach(v=>add(src,v))
 return {scanned,latest,hits:top.length}
}
if(local){
 await source('zj',tender)
 if(!sources.zj.ok||sources.zj.failed)throw Error('Incomplete local sweep')
}else{
 const mirror=read('zhejiang-latest.json',null)
 if(mirror?.source?.ok&&mirror.source.at>=(old.sources.zj?.at||'')&&Date.parse(stamp.replace(' ','T')+'+08:00')-Date.parse(mirror.source.at.replace(' ','T')+'+08:00')<=24*3600000){
  for(const x of mirror.rows){
   if(!x.id.startsWith('zj-')||!x.url.startsWith(tenderBase+'/jyxxgk/')||!firms.map[x.code])throw Error('invalid supplemental row')
   add('zj',x)
  }
  sources.zj={...mirror.source,local:true}
 }else await source('zj',tender)
 await Promise.all([source('cn',notices),source('tw',monthly),source('otc',monthly)])
}
const rank=v=>v.src==='zj'&&v.end&&v.end<today?v.score-25:v.score
let rows=[]
for(let [k,cap] of [['zj',220],['cn',240],['tw',105],['otc',105]]){
 rows.push(...[...events.values()].filter(r=>r.src===k&&days(today,r.date)<(k==='zj'?90:k==='cn'?45:150)).sort((a,b)=>b.date.localeCompare(a.date)||rank(b)-rank(a)).slice(0,cap))
}
if((!local&&!rows.length)||!Object.values(sources).some(s=>s.ok))throw Error('No usable feed. Keeping last good release.')
const history=(old.history||[]).filter(x=>x.day!==today).slice(-59)
history.push({day:today,total:rows.length,ok:Object.values(sources).filter(v=>v.ok).length,new:rows.filter(v=>v.first.startsWith(today)).length})
const out={schema:1,at:stamp,year:firms.year,companies:Object.keys(firms.map).length,sources,history,rows,checked:old.checked}
mkdirSync('public',{recursive:true})
writeFileSync(path,JSON.stringify(out))
if(local){
 const mirror={source:sources.zj,rows:rows.filter(r=>r.src==='zj')}
 writeFileSync('zhejiang-latest.json',JSON.stringify(mirror))
}
console.log(stamp,rows.length,history.at(-1))
