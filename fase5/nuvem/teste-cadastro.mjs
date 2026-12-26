// Fluxo do cliente sem rede externa. As respostas de autenticação e do banco são simuladas.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const cfg={SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
const ativo=iniciar(cfg,0,{cadastro:true}),padrao=iniciar(cfg,0)
await Promise.all([ativo,padrao].map(s=>once(s,'listening')))
const origem=s=>'http://localhost:'+s.address().port
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,390,1366]){
  const p=await browser.newPage({viewport:{width,height:760},locale:'pt-BR',serviceWorkers:'block'})
  p.setDefaultTimeout(5000)
  const erros=[],chamadas=[],password=randomUUID(),codigo=randomUUID()
  const fraca=randomUUID(),nome='André Lima'
  let email='cliente@example.org',divergente=true,fichaRecusada=false
  p.on('pageerror',e=>erros.push(e.message))
  await p.route('**/*',async rota=>{
   const req=rota.request(),{origin,pathname}=new URL(req.url())
   if([origem(ativo),origem(padrao)].includes(origin))return rota.continue()
   const headers={'Access-Control-Allow-Origin':origem(ativo),'Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   const reply=(json,status=200)=>rota.fulfill({headers,json,status})
   try{
    assert.equal(origin,url)
    if(req.method()==='OPTIONS')return reply({})
    assert.equal(req.method(),'POST')
    assert.equal(req.headers().apikey,cfg.SUPABASE_PUBLISHABLE_KEY)
    const dados=req.postDataJSON()
    chamadas.push(pathname.split('/').pop())
    if(pathname==='/auth/v1/signup'){
     if(dados.password===fraca)return reply({code:'weak_password'},422)
     assert.deepEqual(dados,{email,password})
     assert(!req.headers().authorization)
     return reply({id:'u'})
    }
    if(pathname==='/auth/v1/verify'){
     assert(!req.headers().authorization)
     assert.deepEqual(dados,{type:'signup',email,token:dados.token})
     if(dados.token==='123456')return reply({code:'otp_expired'},403)
     assert.equal(dados.token,'045678')
     return reply({access_token:'teste',user:{id:'u',email:divergente?'outro@example.org':email,email_confirmed_at:'2026-12-01T00:00:00Z'}})
    }
    if(pathname==='/auth/v1/token'){
     assert.deepEqual(dados,{email,password})
     assert(!req.headers().authorization)
     return reply({access_token:'teste'})
    }
    assert.equal(req.headers().authorization,'Bearer teste')
    if(pathname==='/auth/v1/logout')return reply({})
    if(pathname==='/rest/v1/rpc/wv_primeiro_cliente'){
     assert.deepEqual(dados,{nome})
     return fichaRecusada?reply({code:'42501'},403):reply({linked:true})
    }
    if(pathname==='/rest/v1/rpc/wv_aceitar_convite'){
     assert.deepEqual(dados,{codigo})
     return reply({linked:true})
    }
    assert.equal(pathname,'/rest/v1/rpc/wv_autoatendimento')
    assert.deepEqual(dados,{acao:'catalogo',dados:{}})
    return reply({today:'2030-02-01',now:'09:00:00',name:'WV teste',open:true,services:[],professionals:[]})
   }catch(e){
    erros.push(e.message)
    return reply({},500)
   }
  })
  await p.goto(origem(padrao)+'/cliente')
  assert(!await p.isVisible('#criar-conta'))
  await p.goto(origem(ativo)+'/')
  assert(!await p.isVisible('#criar-conta'))
  await p.goto(origem(ativo)+'/cliente')
  const enviar=id=>p.locator('#'+id+' button:not([type=button])').click()
  async function conferir(){
   assert.deepEqual(erros,[])
   assert.equal(p.url(),origem(ativo)+'/cliente')
   assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length&&document.documentElement.scrollWidth<=innerWidth))
  }
  for(const primeira of [true,false]){
   divergente=primeira
   chamadas.length=0
   await p.click('#criar-conta')
   await p.fill('#cadastro [name=email]',email)
   await p.fill('#cadastro [name=password]',password)
   await p.fill('#cadastro [name=repeat]',randomUUID())
   await enviar('cadastro')
   assert.deepEqual(chamadas,[])
   assert(await p.isVisible('#cadastro'))
   await conferir()
   if(primeira){
    await p.fill('#cadastro [name=password]',fraca)
    await p.fill('#cadastro [name=repeat]',fraca)
    await enviar('cadastro')
    await p.waitForSelector('#cadastro button[type=submit]:enabled')
    assert(!await p.isVisible('#verificar-email'))
    assert.deepEqual(chamadas,['signup'])
    chamadas.length=0
   }
   await p.fill('#cadastro [name=password]',password)
   await p.fill('#cadastro [name=repeat]',password)
   await enviar('cadastro')
   await p.waitForSelector('#verificar-email:visible')
   assert.deepEqual(chamadas,['signup'])
   assert.equal(await p.inputValue('#cadastro [name=password]'),'')
   assert.equal(await p.inputValue('#cadastro [name=repeat]'),'')
   await conferir()
   const campo='#verificar-email [name=token]'
   await p.fill(campo,'123456')
   const recusada=p.waitForResponse(r=>r.url()===url+'/auth/v1/verify'&&r.status()===403)
   await enviar('verificar-email')
   await recusada
   await p.waitForSelector('#verificar-email button:not([type=button]):enabled')
   assert(!await p.isVisible('#inserir-convite'))
   assert.deepEqual(chamadas,['signup','verify'])
   await p.fill(campo,'045678')
   await enviar('verificar-email')
   const esperadas=['signup','verify','verify']
   if(primeira){
    await p.waitForSelector('#login:visible')
    await p.waitForSelector('#criar-conta:enabled')
    assert.deepEqual(chamadas,[...esperadas,'logout'])
    assert(!await p.isVisible('#inserir-convite'))
    assert(!await p.isVisible('#cliente'))
    await conferir()
    continue
   }
   await p.waitForSelector('#inserir-convite:visible')
   assert.equal(await p.inputValue(campo),'')
   await conferir()
   async function novaFicha(){
    await p.click('#primeira-visita')
    await p.fill('#nova-ficha [name=nome]',nome)
    await conferir()
    await p.getByRole('button',{name:'Criar ficha e agendar',exact:true}).click()
    esperadas.push('wv_primeiro_cliente')
   }
   fichaRecusada=true
   await novaFicha()
   await p.waitForSelector('#inserir-convite:visible')
   assert.deepEqual(chamadas,esperadas)
   assert(!await p.isVisible('#cliente'))
   await p.fill('#inserir-convite [name=codigo]',codigo)
   await enviar('inserir-convite')
   await p.waitForSelector('#confirmar-vinculo:visible')
   assert.deepEqual(chamadas,esperadas)
   assert.equal(await p.inputValue('#inserir-convite [name=codigo]'),'')
   await conferir()
   await p.click('#confirmar-vinculo')
   await p.getByText(/ainda não liberou serviços/).waitFor()
   assert.deepEqual(chamadas,[...esperadas,'wv_aceitar_convite','wv_autoatendimento'])
   await conferir()
   await p.click('#sair')
   await p.waitForSelector('#login:visible')
   await conferir()
   await p.reload()
   await p.fill('#login [name=email]',email)
   await p.fill('#login [name=password]',password)
   await enviar('login')
   await p.getByText(/ainda não liberou serviços/).waitFor()
   assert.deepEqual(chamadas.slice(-3),['logout','token','wv_autoatendimento'])
   await conferir()
   await p.click('#sair')
   await p.waitForSelector('#login:visible')
   await p.click('#criar-conta')
   email='novo@example.org'
   await p.fill('#cadastro [name=email]',email)
   await p.fill('#cadastro [name=password]',password)
   await p.fill('#cadastro [name=repeat]',password)
   chamadas.length=0
   await enviar('cadastro')
   await p.fill(campo,'045678')
   await enviar('verificar-email')
   fichaRecusada=false
   await novaFicha()
   await p.getByText(/ainda não liberou serviços/).waitFor()
   assert.deepEqual(chamadas,['signup','verify','wv_primeiro_cliente','wv_autoatendimento'])
   await conferir()
  }
  console.log(width,'px · simulação local OK · ativação restrita, senhas divergentes, senha fraca, ficha recusada e primeira visita, código recusado e nova tentativa, e-mail divergente, aceite explícito, catálogo, reentrada sem convite, limpeza e largura')
  await p.close()
 }
}finally{await browser.close();ativo.close();padrao.close()}
