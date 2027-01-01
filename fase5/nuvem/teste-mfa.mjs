import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,{somenteEquipe:true})
await once(server,'listening')
const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,1366]){
  const p=await b.newPage({viewport:{width,height:810}})
  p.setDefaultTimeout(3500)
  const factors=width===320?[]:[{id:'f1',factor_type:'totp',status:'verified'}]
  let calls=0,revogado=false
  await p.route(url+'/**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname
   const respond=(json,status=200)=>r.fulfill({json,status,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}})
   if(req.method()==='OPTIONS')return respond({})
   if(path==='/auth/v1/token')return respond({access_token:'primeira',user:{factors}})
   if(path==='/auth/v1/factors')return respond({id:'f1',totp:{secret:'EXEMPLOLOCAL'}})
   if(path==='/auth/v1/factors/f1/challenge')return respond({id:'desafio'})
   if(path==='/auth/v1/factors/f1/verify')return req.postDataJSON().code==='234567'?respond({access_token:'segunda'}):respond({},422)
   if(path==='/rest/v1/rpc/wv_meu_perfil'){
    calls++
    assert.equal(req.headers().authorization,'Bearer segunda')
    return respond(revogado?null:{unidade:'loja',profissional:'p',nome:'Teste',dono:true})
   }
   return respond({},403)
  })
  await p.goto('http://127.0.0.1:'+server.address().port)
  await p.fill('#login [name=email]','teste@example.org')
  await p.fill('#login [name=password]','simulado')
  await p.click('#login button')
  await p.waitForSelector('#mfa-codigo')
  assert.equal(await p.isVisible('#mfa-segredo'),!factors.length)
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await p.fill('#mfa-codigo','123456')
  await p.click('#mfa button')
  await p.waitForFunction(()=>document.querySelector('#aviso').textContent.includes('código'))
  assert.equal(calls,0)
  await p.fill('#mfa-codigo','234567')
  await p.click('#mfa button')
  await p.waitForSelector('#painel')
  assert.equal(calls,1)
  assert.equal(await p.textContent('#mfa-segredo'),'')
  assert.equal(await p.inputValue('#mfa-codigo'),'')
  revogado=true
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await p.waitForSelector('#login:visible')
  assert.equal(await p.locator('#painel').count(),0)
  await p.getByText(/confirmar seu acesso/).waitFor()
  console.log(width,'px · MFA simulado, recusa de código inválido, troca de sessão e limpeza OK')
  await p.close()
 }
}finally{await b.close();server.close()}
