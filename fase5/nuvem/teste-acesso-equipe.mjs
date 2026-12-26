import {once} from 'node:events'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const app=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,{equipe:true})
await once(app,'listening')
const base='http://localhost:'+app.address().port
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,390,1366]){
  const p=await browser.newPage({viewport:{width,height:820}})
  const id=randomUUID(),erros=[],pedidos=[]
  p.setDefaultTimeout(4000)
  p.on('pageerror',e=>erros.push(e.message))
  await p.route('**/*',async r=>{
   const req=r.request(),{origin,pathname}=new URL(req.url())
   if(origin===base)return r.continue()
   assert.equal(origin,url)
   const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'authorization,apikey,content-type'}
   const reply=(json,status=200)=>r.fulfill({headers,body:JSON.stringify(json),status,contentType:'application/json'})
   if(req.method()==='OPTIONS')return reply({})
   if(pathname==='/auth/v1/token')return reply({access_token:'teste'})
   if(pathname==='/auth/v1/logout')return reply({})
   if(pathname.endsWith('/wv_meu_perfil'))return reply(null)
   assert(pathname.endsWith('/wv_convite_equipe'))
   const {acao,convite}=req.postDataJSON()
   pedidos.push(acao)
   if(acao==='ler')return reply({id,name:'Ana',shop:'WV Barbearia'})
   assert.equal(convite,id)
   return reply({code:'42501'},403)
  })
  await p.goto(base)
  await p.fill('#login [name=email]','ana@example.org')
  await p.fill('#login [name=password]','teste')
  await p.click('#login button')
  await p.waitForSelector('#aceitar-equipe:visible')
  assert.equal(await p.locator('#painel').count(),0)
  assert.deepEqual(pedidos,['ler'])
  assert((await p.innerText('main')).includes('WV Barbearia'))
  assert(await p.evaluate(async()=>{await document.fonts.ready;return document.fonts.check('16px Inter')&&document.documentElement.scrollWidth<=innerWidth}))
  if(width===390)await p.screenshot({path:'/tmp/wv-revisao-equipe.png'})
  await p.click('#aceitar-equipe')
  await p.waitForSelector('#login:visible')
  assert.deepEqual(pedidos,['ler','aceitar'])
  assert.equal(await p.locator('#painel').count(),0)
  assert.equal(await p.inputValue('#login [name=password]'),'')
  assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length))
  assert.deepEqual(erros,[])
  console.log(width,'px · convite retirado durante a revisão não abre o painel, credenciais limpas e largura OK')
  await p.close()
 }
}finally{await browser.close();app.close()}
