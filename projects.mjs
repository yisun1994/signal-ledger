import {load,read,wait,stamp} from './market.mjs'
import {writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const base='https://www.mee.gov.cn/ywdt/gsgg/gongshi/',path='public/projects.json'
const prior=read(path,read('initial-projects.json',{rows:[]})), map=new Map(prior.rows.map(p=>[p.id,p]))
const strip=s=>s.replace(/<[^>]+>|&nbsp;|\s/g,'').replaceAll('&amp;','&')
let pages=0,failures=0,scanned=0
try{
 const page=await load(base,true)
 const links=[...page.matchAll(/class="ll_xxgk_gsq_list_a" href="(\.\/gsq\/\d{6}\/t(\d{8})_\d+\.shtml)"[^>]*>([^<]+)<\/a>/g)].filter(a=>/环境影响评价/.test(a[3])).slice(0,16)
 if(!links.length)throw Error('empty list')
 for(const [,path,date,title] of links){
  const url=new URL(path,base).href
  const stage=title.includes('受理')?'文件受理':title.includes('拟进行审查')?'拟审查':title.includes('拟作出')?'拟审批':'公示'
  try{
   await wait(400)
   const html=await load(url,true)
   const tr=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/ig)].map(x=>[...x[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/ig)].map(x=>strip(x[1])))
   const h=tr.find(a=>a.some(t=>t.startsWith('项目名称')))
   if(!h||!h.includes('建设单位'))throw Error('format')
   let found=0
   for(let row of tr){
    if(!/^\d+$/.test(row[0]))continue
    const name=row[h.findIndex(t=>t.startsWith('项目名称'))],area=row[h.indexOf('建设地点')],unit=row[h.indexOf('建设单位')]
    if(!name||!unit||!area||unit.length>150||area.length>120||name.length>240)continue
    const key=createHash('sha256').update(name+unit+url).digest('hex').slice(0,20)
    const id='eia-'+key
    map.set(id,{id,title:name,unit,area,date:date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6),stage,url,first:map.get(id)?.first||stamp})
    scanned++;found++
   }
   if(!found)throw Error('empty table')
   pages++
  }catch{failures++}
 }
}catch{failures++}
let rows=[...map.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,240)
if(!pages||failures)console.log('::warning::EIA feed partially or wholly unavailable')
const info={at:pages?stamp:prior.at||null,attempt:stamp,pages,failures,scanned,rows}
writeFileSync(path,JSON.stringify(info))
console.log('EIA',pages,failures,rows.length)