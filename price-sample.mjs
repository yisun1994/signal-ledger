import {symbols} from './quotes.mjs'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {setTimeout as pause} from 'node:timers/promises'
const dir=process.argv[2]||'.sample'
mkdirSync(dir,{recursive:true})
for(const k of ['SPY',...symbols]){
 const file=dir+'/hist-'+k+'.json'
 if(existsSync(file)&&JSON.parse(readFileSync(file)).data.symbol===k)continue
 const url='https://api.nasdaq.com/api/quote/'+k+'/historical?assetclass='+(k==='SPY'?'etf':'stocks')+'&limit=600&fromdate=2024-11-01&todate=2026-12-14'
 try{
  const r=await fetch(url,{signal:AbortSignal.timeout(16000)})
  if(!r.ok)throw Error('HTTP '+r.status)
  const j=await r.json()
  assert.equal(j.data.symbol,k)
  assert.equal(j.data.totalRecords,j.data.tradesTable.rows.length)
  writeFileSync(file,JSON.stringify(j))
  console.log(k,j.data.totalRecords)
 }catch(e){console.log(k,e.message);process.exitCode=1}
 await pause(700)
}