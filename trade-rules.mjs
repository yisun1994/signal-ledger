import {symbols,cutoff} from './quotes.mjs'
const names={PLTR:'Palantir',MMS:'Maximus',TYL:'Tyler Technologies',SYK:'Stryker',BSX:'Boston Scientific',ISRG:'Intuitive Surgical',ABT:'Abbott',RMD:'ResMed',DXCM:'Dexcom',PODD:'Insulet',MDT:'Medtronic',NVDA:'英伟达',VRT:'Vertiv',ETN:'Eaton'}
const pct=(a,b)=>b>0?(100*(a/b-1)).toFixed(1)+'%':'基数不足'
const period=v=>v.periods.map(a=>a.join(' 至 ')).join(' 对比 ')
function evidence(code,u,c){
 const key={NVDA:'proc',VRT:'vertiv',ETN:'eaton'}[code]
 const v=key?c[key]:u[code]||u.med
 const meta={at:v?.at,failed:!!v?.failed}
 if(key&&v?.inventory&&v?.revenue&&v?.parts?.[2]?.year>0&&v.revenue.year>0&&v.revenue.end===v.parts[2].end){
  const a=v.revenue,b=v.parts[2],sales=a.val/a.year,stock=b.val/b.year
  return {...meta,type:'设备库存',until:a.end,period:'截至 '+a.end+' 的单季营收与期末产成品，各自同比',bias:sales>1&&stock<=sales?1:stock>sales&&sales<1?-1:0,
   facts:['单季营收同比 '+pct(a.val,a.year),'产成品同比 '+pct(b.val,b.year),'总库存同比 '+pct(v.inventory.val,v.inventory.year)],
   logic:'营收增长且产成品增速不高于营收才通过。扩产、并购或交付批次都可能改变库存。',
   confirm:'核对下一季交付、毛利率和现金回款。若营收减少且产成品增速高于营收，撤销增长假设。',
   link:'compute.html#stocks',source:v.url}
 }
 if(!key&&v?.stats?.length===2&&v.periods){
  const [a,b]=v.stats
  const base=b.net>0&&b.remaining>0
  const bias=!base?0:a.net>b.net&&a.remaining>b.remaining&&a.agencies>=b.agencies?1:a.net<b.net&&a.remaining<b.remaining?-1:0
  return {...meta,type:'联邦合同',until:v.periods[0][1],period:period(v),bias,
   facts:['非国防合同净承诺同比 '+pct(a.net,b.net),'两期各去最大合同后同比 '+pct(a.remaining,b.remaining),'正净额机构 '+b.agencies+' → '+a.agencies+' 家'],
   logic:'总额和剔除大单后的净额都增长，且机构数未减少，才视为需求改善。承诺额可能来自续约前移，不能直接算作收入。',
   confirm:'核实新增订单、政府业务收入和回款。若下次两种口径都下降，撤销本次需求改善假设。',
   link:'us.html#fed',source:a.awards?.[0]?'https://www.usaspending.gov/award/'+encodeURIComponent(a.awards[0].id)+'/':'https://www.usaspending.gov/',sourceName:'一笔样本合同'}
 }
 const meds=!key&&v?.rows?.find(x=>x.symbol===code)
 if(meds?.stats?.length===2){
  const [a,b]=meds.stats
  return {...meta,type:'器械准入',until:v.periods[0][1],period:period(v),bias:b.count>=5&&a.count>b.count&&a.codes>b.codes?1:b.count>=5&&a.count<b.count&&a.codes<b.codes?-1:0,
   facts:['510(k) 记录 '+b.count+' → '+a.count+' 件','产品代码 '+b.codes+' → '+a.codes+' 类','件数同比 '+pct(a.count,b.count)],
   logic:'去年同期至少 5 件，且件数与代码覆盖都增加才通过。软件升级可能重复计入，准入本身无法证明销量。',
   confirm:'核对新品上市、医院采购和分部收入。若下次件数和代码数同时下降，撤销产品扩张假设。',
   link:'us.html#med',source:a.records[0]?'https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID='+encodeURIComponent(a.records[0].key):'https://www.fda.gov/medical-devices',sourceName:'一条 FDA 原始记录'}
 }
 return {type:'缺少证据',failed:true,bias:0,facts:['本轮未取得完整数据'],logic:'无法判断业务方向。',confirm:'等待完整披露后再评估。',link:key?'compute.html':'us.html'}
}
export function levels(v){
 if(!v?.rows||v.rows.length!==21)return null
 const [latest,...past]=v.rows
 const high=Math.max(...past.map(r=>r[1])),low=Math.min(...past.slice(0,10).map(r=>r[2]))
 const avgRange=Math.round(v.rows.slice(0,14).reduce((n,[,h,l],i)=>n+Math.max(h,v.rows[i+1][3])-Math.min(l,v.rows[i+1][3]),0)/14)
 return {day:latest[0],close:latest[3],high,low,limit:high+avgRange,from:past[19][0]}
}
export function quote(v){
 const result=levels(v)
 if(!result)return null
 let expires=Date.parse(result.day)+86400000
 while(cutoff(new Date(expires))<=result.day)expires+=3600000
 return {...result,at:v.at,failed:!!v.failed,url:v.url,expires}
}
function regional(r,feed){
 const rev=['tw','otc'].includes(r.src),project=r.src==='zj',src=feed.sources[r.src]
 const affected=rev&&/併購|收購|處分|一次性|併入|納入合併|合併|出售/.test(r.title)
 const risk=r.tag==='风险变化'||(rev&&!affected&&r.yoy<0&&r.mom<0)
 const fact=rev?'营收同比 '+r.yoy+'% · 环比 '+r.mom+'%':project?(r.joint?'联合体份额未确认':r.ratio==null?'未核实相对规模':'候选报价占年营收 '+r.ratio+'%'):'公告标题命中规则，未核实正文'
 return {code:r.code,name:r.name,id:r.id,market:rev?'台股':'A 股',type:r.tag,bias:risk?-1:0,at:src?.at,until:r.date.slice(0,10),period:rev?r.date.slice(0,7)+' 月报':r.date,failed:!src?.ok||!!src.failed,
 facts:[r.title||r.tag,fact,project?'公示截止 '+(r.end||'待核实'):'收录于 '+r.first],
 logic:rev?affected?'存在并购或一次性因素，不能外推增长。':'单月营收不代表利润，需排除基数和汇率影响。':project?'候选结果尚不能确认为公司订单。':'标题可能遗漏附加条件或风险敞口，先核实公告原文。',
 confirm:rev?'等下月同口径营收和毛利率验证。若增长来自一次性并表，撤销增长假设。':project?'等待正式中标、合同签署和权益份额确认。落标或项目终止则撤销计划。':risk?'核实损失金额、担保责任和现金流。若损失影响原持仓逻辑，复核减仓或退出。':'核实合同金额、约束条款和履约进度。终止或重大延期则撤销计划。',
 link:'research.html#live/'+r.code,source:r.url}
}
export function plans(feed,us,compute,quotes){
 const rows=symbols.map(code=>({code,id:code,market:'美股',name:names[code],...evidence(code,us.groups,compute.groups),q:quote(quotes.groups[code])}))
 return {at:quotes.at,rows:rows.concat(feed.rows.map(r=>regional(r,feed)))}
}