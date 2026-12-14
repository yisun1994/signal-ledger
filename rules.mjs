export function classify(a,firms){
const clean=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,200)
let date=a.display_time.slice(0,16),title=clean(a.title),code=a.codes.find(x=>firms.map[x.stock_code])?.stock_code
  
  if(!code||/游戏|电竞|募集资金|理财|信贷|租赁|担保/.test(title))return
  let cls=[[/终止|解除|违约|取消中标|流标|暂停履行/,'风险变化',65],[/预中标|中标候选人/,'预中标',52],[/中标|中选|成交通知书/,'中标公告',56],[/定点通知|项目定点|获得定点/,'定点通知',53],[/扩产|扩建|新建产能|投资建设|开工(?!物料)|投产/,'产能变化',48],[/重大合同|销售合同|采购合同|签订.{0,10}合同|订单/,'合同动态',45]].find(x=>x[0].test(title))
  if(!cls||cls[1]==='风险变化'&&!/项目|合同|订单|中标|合作协议/.test(title))return
  const [name,,,sector]=firms.map[code]
  return {id:a.art_code,code,name,sector,date,tag:cls[1],score:cls[2],title:title.replace(/^[^:：]+[:：]/,''),url:'https://pdf.dfcfw.com/pdf/H2_'+a.art_code+'_1.pdf'}
}