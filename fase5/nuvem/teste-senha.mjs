import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste',WV_MFA:'sim'},0)
await once(server,'listening')
const site='http://localhost:'+server.address().port
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const rota of ["/cliente","/"])for(const width of [320,390,1366]){
  const protegido=rota==='/'&&width!==320
  const context=await browser.newContext({viewport:{width,height:750}})
  context.setDefaultTimeout(4000)
  const errors=[],email='teste@example.org',password=randomUUID()
  let challenge,updated=0,exchange=0,logout=0,restricted=false
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS'}
  await context.route(url+'/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname
   if(req.method()==='OPTIONS')return route.fulfill({headers})
   const data=req.postDataJSON()
   const reply=json=>route.fulfill({headers,json})
   if(path==='/auth/v1/recover'){
    assert.equal(new URL(req.url()).searchParams.get('redirect_to'),site+rota)
    assert.equal(data.code_challenge_method,'s256')
    assert.equal(data.email,email)
    challenge=data.code_challenge
    return reply({})
   }
   if(path==='/auth/v1/token'){
    exchange++
    assert.equal(data.auth_code,'teste')
    assert.equal(createHash('sha256').update(data.code_verifier).digest('base64url'),challenge)
    return reply({access_token:'teste',user:{email,factors:protegido?[{id:'totp',status:'verified',factor_type:'totp'}]:[]}})
   }
   if(path.startsWith('/auth/v1/factors/')){
    assert.equal(req.headers().authorization,'Bearer teste')
    if(path.endsWith('/challenge'))return reply({id:'desafio'})
    if(data.code!=='234567')return route.fulfill({headers,status:422,json:{}})
    return reply({access_token:'verificado'})
   }
   assert.equal(req.headers().authorization,protegido?'Bearer verificado':'Bearer teste')
   if(rota==='/cliente'&&path==='/rest/v1/rpc/wv_autoatendimento'){
    assert.deepEqual(data,{acao:'catalogo',dados:{}})
    return reply(restricted?null:{services:[],professionals:[]})
   }
   if(rota==='/'&&path==='/rest/v1/rpc/wv_meu_perfil')return reply(restricted?null:{profissional:'p',unidade:'u',dono:true})
   if(path==='/auth/v1/user'){
    assert.equal(req.method(),'PUT')
    assert(data.password===password)
    updated++
    return reply({id:'conta'})
   }
   if(path==='/auth/v1/logout'){logout++;return reply({})}
   throw Error('Caminho inesperado')
  })
  const abrir=async(query='')=>{
   const page=await context.newPage()
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(site+rota+query)
   return page
  }
  const p=await abrir()
  await p.locator('#primeiro').waitFor()
  const solicitar=async()=>{
   await p.fill('[name=email]',email)
   await p.click('#primeiro')
   await p.getByText(/Confira seu e-mail/).waitFor()
  }
  await solicitar()
  const validar=async page=>{
   if(!protegido)return
   await page.waitForSelector('#mfa-codigo')
   assert.equal(await page.isVisible('#nova'),false)
   await page.fill('#mfa-codigo','123456')
   await page.click('#mfa button')
   await page.getByText(/código mais recente/).waitFor()
   assert.equal(await page.isVisible('#nova'),false)
   await page.fill('#mfa-codigo','234567')
   await page.click('#mfa button')
   assert.equal(await page.locator('#painel').count(),0)
  }
  const q=await abrir('?code=teste')
  await validar(q)
  await q.waitForSelector('#nova:visible')
  assert.equal(q.url(),site+rota)
  assert(await q.evaluate(()=>document.body.scrollWidth<=innerWidth&&!localStorage.length))
  await q.fill('#senha1',password)
  await q.fill('#senha2',randomUUID())
  await q.click('#nova button')
  assert.equal(updated,0)
  await q.fill('#senha2',password)
  await q.click('#nova button')
  await q.waitForSelector('#login:visible')
  assert.equal(updated,1)
  assert.equal(logout,1)
  assert.equal(await q.inputValue('#senha1'),'')
  const replay=await abrir('?code=teste')
  await replay.getByText(/Solicite outro link/).waitFor()
  assert.equal(exchange,1)
  restricted=true
  await p.reload()
  await solicitar()
  const denied=await abrir('?code=teste')
  await validar(denied)
  await denied.getByText(/Solicite outro link/).waitFor()
  assert.equal(await denied.isVisible('#nova'),false)
  assert.equal(logout,2)
  assert.deepEqual(errors,[])
  await context.close()
  console.log(rota,width,'px · simulação OK · pedido, retorno em outra aba, divergência, senha, saída, link repetido e ausência de vínculo')
 }
}finally{await browser.close();server.close()}
