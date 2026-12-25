import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const cfg={SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
const server=iniciar(cfg,0)
await once(server,'listening')
const base='http://localhost:'+server.address().port
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,390,1366]){
  const p=await browser.newPage({viewport:{width,height:740}})
  const erros=[],pedidos=[],codigo=randomUUID()
  p.setDefaultTimeout(4000)
  p.on('pageerror',e=>erros.push(e.message))
  let liberar,aguardando
  const atraso=new Promise(resolve=>liberar=resolve)
  const inicioSaida=new Promise(resolve=>aguardando=resolve)
  await p.route(url+'/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   if(req.method()==='OPTIONS')return route.fulfill({headers})
   const reply=(json,status=200)=>route.fulfill({headers,json,status})
   const data=req.postDataJSON()
   if(path==='/auth/v1/token'){
    assert.deepEqual(Object.keys(data).sort(),['email','password'])
    return reply({access_token:'teste'})
   }
   if(path==='/auth/v1/logout'){
    if(pedidos.length){aguardando();await atraso}
    return reply({})
   }
   pedidos.push([path,data])
   return reply({code:'42501'},403)
  })
  await p.goto(base+'/')
  assert(!await p.isVisible('#usar-convite'))
  await p.goto(base+'/cliente')
  await p.clock.install()
  for(const acao of ['cancelar','expirar','confirmar']){
   const confirmar=acao==='confirmar'
   await p.click('#usar-convite')
   await p.fill('#login [name=email]','cliente@example.org')
   await p.fill('#login [name=password]','exemplo')
   await p.fill('#codigo-convite','incorreto')
   await p.click('#login button')
   assert(!(await p.locator('#codigo-convite').evaluate(n=>n.validity.valid)))
   await p.fill('#codigo-convite',codigo)
   await p.click('#login button')
   await p.waitForSelector('#confirmar-vinculo:visible')
   assert.equal(pedidos.length,0)
   assert.equal(await p.inputValue('#codigo-convite'),'')
   assert(!p.url().includes(codigo))
   assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length&&document.documentElement.scrollWidth<=innerWidth))
   if(acao==='expirar'){
    await p.clock.fastForward(901000)
    await p.getByText(/convite expirou/i).waitFor()
   }else await p.click(confirmar?'#confirmar-vinculo':'#cancelar-vinculo')
   if(confirmar){
    await inicioSaida
    assert.equal(await p.textContent('#conta-convite'),'')
    liberar()
   }
   await p.waitForSelector('#login:visible')
   assert.equal(await p.inputValue('#login [name=password]'),'')
   assert.equal(await p.locator('#cliente,#painel').count(),0)
   assert.equal(pedidos.length,Number(confirmar))
  }
  assert.deepEqual(pedidos[0],['/rest/v1/rpc/wv_aceitar_convite',{codigo}])
  assert.deepEqual(erros,[])
  console.log(width,'px · convite inválido, confirmação explícita, desistência, expiração, recusa, limpeza em conexão lenta e largura OK')
  await p.close()
 }
}finally{await browser.close();server.close()}
