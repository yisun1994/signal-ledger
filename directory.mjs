import {readFileSync,writeFileSync} from 'node:fs';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function query(reportName,columns,filter){
 let rows=[];
 for(let pageNumber=1;pageNumber<=20;pageNumber++){
  const qs=new URLSearchParams({reportName,columns,filter,pageSize:'500',pageNumber,sortColumns:'SECUCODE',sortTypes:'1'});
  const r=await fetch('https://datacenter-web.eastmoney.com/api/data/v1/get?'+qs,{signal:AbortSignal.timeout(20000)});
  const v=await r.json();if(!v.result)throw Error(v.message)
  rows.push(...v.result.data);
  if(pageNumber>=v.result.pages)return rows;
  await wait(400)
 }
 throw Error('Unexpected pagination')
}
export async function directory(year){
 const list=await query('RPT_F10_BASIC_ORGINFO','SECUCODE,SECURITY_CODE,SECURITY_NAME_ABBR,ORG_NAME,STR_CODEA','(STR_CODEA>"0")')
 const rev=await query('RPT_LICO_FN_CPD','SECUCODE,SECURITY_CODE,SECURITY_NAME_ABBR,TOTAL_OPERATE_INCOME,BOARD_NAME',"(REPORTDATE='"+year+"-12-31'\u0029(SECURITY_TYPE=\"A股\")")
 const names=new Map(list.map(x=>[x.SECUCODE,x.ORG_NAME]))
 const map={}
 for(let v of rev){
  if(!names.has(v.SECUCODE)||!v.BOARD_NAME||/游戏|互联网娱乐/.test(v.BOARD_NAME)||!v.SECURITY_NAME_ABBR||!/^\d{6}$/.test(v.SECURITY_CODE))continue
  map[v.SECURITY_CODE]=[v.SECURITY_NAME_ABBR,names.get(v.SECUCODE),Math.round(v.TOTAL_OPERATE_INCOME)||0,v.BOARD_NAME]
 }
 if(Object.keys(map).length<4000||!map['601789'])throw Error('Incomplete mapping: '+Object.keys(map).length)
 return {year,map}
}
if(process.argv[2]==='build'){
const v=await directory(2025);console.log(Object.keys(v.map).length,v.map['601789']);writeFileSync('directory.json',JSON.stringify(v))
}