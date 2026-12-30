import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const app=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,{cadastro:true})
await once(app,'listening')
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 const p=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR'})
 await p.clock.install()
 const erros=[],email='ana@example.org'
 let saidas=0,confirmada=true
 p.on('pageerror',e=>erros.push(e.message))
 p.setDefaultTimeout(5000)
 await p.route(url+'/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,content-type,authorization'}
  const reply=(json,status=200)=>r.fulfill({headers,json,status})
  if(req.method()==='OPTIONS')return reply({})
  if(path==='/auth/v1/token'||path==='/auth/v1/signup')
   return reply({access_token:'teste',user:{email,email_confirmed_at:confirmada?'2026-01-02':null}})
  if(path==='/auth/v1/logout'){saidas++;return reply({})}
  if(path==='/rest/v1/rpc/wv_autoatendimento')return reply({code:'42501'},403)
  erros.push(path)
  return reply({},400)
 })
 await p.goto('http://localhost:'+app.address().port+'/cliente')
 await p.click('#criar-conta')
 if(process.env.WV_CAPTURAS)await p.screenshot({path:'/tmp/wv-criar-conta.png'})
 await p.fill('#cadastro [name=email]',email)
 for(const nome of ['password','repeat'])await p.fill('#cadastro [name='+nome+']','exemplo-de-teste')
 await p.click('#cadastro button')
 await p.getByText(/Não foi possível iniciar a confirmação/).waitFor()
 assert.equal(saidas,1)
 async function entrar(informado=email){
  await p.fill('#login [name=email]',informado)
  await p.fill('#login [name=password]','exemplo-de-teste')
  await p.click('#login button')
 }
 await entrar()
 await p.click('#primeira-visita')
 await p.fill('#nova-ficha [name=nome]','Ana')
 if(process.env.WV_CAPTURAS)await p.screenshot({path:'/tmp/wv-primeira-visita.png'})
 await p.clock.fastForward(901000)
 await p.getByText(/A sessão terminou/).waitFor()
 assert.equal(saidas,2)
 assert.equal(await p.inputValue('#nova-ficha [name=nome]'),'')
 confirmada=false
 await entrar()
 await p.getByText(/conferir seu cadastro/).waitFor()
 assert.equal(saidas,3)
 confirmada=true
 await entrar('outra@example.org')
 await p.waitForFunction(()=>!document.querySelector('#login button').disabled)
 assert.equal(saidas,4)
 assert(!await p.isVisible('#primeira-visita'))
 assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length))
 assert.deepEqual(erros,[])
 console.log('390 px · interrompe sessão automática no cadastro, retoma conta confirmada, limpa após 15 minutos e impede retomada sem confirmação ou com e-mail divergente OK')
}finally{await browser.close();app.close()}
