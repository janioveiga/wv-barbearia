import {strict as assert} from 'node:assert'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const banco='https://abcdefghijklmnopqrst.supabase.co'
const eventos=[]
const app=iniciar({SUPABASE_URL:banco,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_apenas_teste'},0,{registrarErro:e=>eventos.push(e)})
await once(app,'listening')
const origem='http://127.0.0.1:'+app.address().port
const post=(tipo,origin=origem)=>fetch(origem+'/monitor',{method:'POST',headers:{origin,'x-vega-erro':tipo}}).then(r=>r.status)
let browser
try{
 assert.equal(await post('execucao','https://outro.test'),403)
 assert.equal(await post('segredo'),403)
 assert.equal(await post('execucao'),204)
 assert.equal(await post('execucao'),204)
 assert.equal(eventos.length,1)
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 const p=await browser.newPage()
 await p.route(banco+'/**',r=>r.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'},body:'segredo'}))
 await p.goto(origem+'/?nome=segredo')
 const espera=p.waitForResponse(r=>r.url()===origem+'/monitor',{timeout:3000})
 assert.equal(await p.evaluate(async url=>(await fetch(url+'/segredo')).status,banco),503)
 assert.equal((await espera).status(),204)
 const rejeicao=p.waitForResponse(r=>r.url()===origem+'/monitor',{timeout:3000})
 await p.evaluate(()=>{Promise.reject(Error('segredo'))})
 await rejeicao
 assert.deepEqual(eventos.map(e=>e.tipo),['execucao','servico','promessa'])
 assert(!JSON.stringify(eventos).includes('segredo'))
 console.log('Monitor local validado, sem dados pessoais nos eventos.')
}finally{await browser?.close();app.close()}
