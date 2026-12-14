import fs from 'node:fs'
export const read=(file,d)=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):d
export const wait=n=>new Promise(r=>setTimeout(r,n))
export const stamp=new Date(Date.now()+28800000).toISOString().slice(0,16).replace('T',' ')
export const day=stamp.slice(0,10),cutoff=stamp.slice(11,13)>='16'?day:new Date(Date.parse(day)-86400000).toISOString().slice(0,10)
export async function load(url,html=false){
 const r=await fetch(url,{signal:AbortSignal.timeout(10500)})
 if(!r.ok)throw Error('HTTP '+r.status)
 const s=await r.text()
 return html?s:JSON.parse(s.replace(/^\uFEFF/,''))
}
export async function cn(code){
 const index=code==='CSI300',id=index?'000300':code,sh=index||code.startsWith('6')
 const u='https://push2his.eastmoney.com/api/qt/stock/kline/get?secid='+(sh?1:0)+'.'+id+'&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=101&fqt=0&end=20500101&lmt=420'
 try{
  const d=(await load(u)).data
  if(d.code!==id||!d.klines.length)throw Error('ticker')
  return Object.fromEntries(d.klines.map(v=>v.split(',')).filter(a=>a[0]<=cutoff&&+a[2]>0&&+a[5]>0).map(a=>[a[0],+a[2]]))
 }catch{
  const sym=(sh?'sh':code.startsWith('9')?'bj':'sz')+id
  const d=await load('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+sym+',day,,,420,')
  if(!d.data[sym]?.day?.length)throw Error('ticker unavailable')
  return Object.fromEntries(d.data[sym].day.filter(a=>a[0]<=cutoff&&+a[2]>0&&+a[5]>0).map(a=>[a[0],+a[2]]))
 }
}
const num=x=>Number(String(x).replaceAll(',',''))
export async function taiwanCalendar(month){
 const x=await load('https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date='+month.replace('-','')+'01&response=json')
 if(x.stat!=='OK'||!x.fields[4].includes('收盤'))throw Error('calendar')
 return Object.fromEntries(x.data.map(r=>{const [y,m,d]=r[0].split('/');return [(+y+1911)+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'),num(r[4])]}).filter(([k,v])=>k.startsWith(month)&&k<=cutoff&&v>0))
}
export async function taiwanPrices(src,date){
 const tw=src==='tw',dt=date.replaceAll('-','')
 const x=await load(tw?'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date='+dt+'&type=ALLBUT0999&response=json':'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+date.replaceAll('-','/')+'&id=&response=json')
 if(x.date!==dt)throw Error('date mismatch')
 const t=x.tables.find(t=>t.fields?.[0]===(tw?'證券代號':'代號')&&t.data.length>100)
 const j=t.fields.indexOf(tw?'收盤價':'收盤')
 if(j<1)throw Error('close column')
 return Object.fromEntries(t.data.filter(r=>num(r[j])>0).map(r=>[r[0],num(r[j])]))
}
export const horizons=[1,5,20,60]
export function assign(r,calendar){
 const dates=Object.keys(calendar).sort().filter(k=>k>r.when.slice(0,10))
 if(!dates.length)return
 const days=[dates[0],...horizons.map(h=>dates[h]||null)]
 if(r.days?.some((v,i)=>v&&days[i]!==v))throw Error('calendar revision: '+r.id)
 r.days=days
 r.series=days.map((d,i)=>d?[r.series?.[i]?.[0]||null,calendar[d]]:null)
}
export const missing=r=>r.series?.some(p=>p&&!p[0])
export function patch(r,quotes){
 r.days?.forEach((d,i)=>{if(d&&!r.series[i][0]&&quotes[d]>0)r.series[i][0]=quotes[d]})
}
export function result(r,i){
 let p=r.series?.[0],q=r.series?.[i]
 if(!p||!q||![...p,...q].every(x=>Number.isFinite(x)&&x>0))return null
 const asset=(q[0]/p[0]-1)*100,benchmark=(q[1]/p[1]-1)*100
 return {asset,benchmark,excess:asset-benchmark}
}