import {piloto} from './piloto.mjs'
import {once} from 'node:events'
// Sessão e banco simulados. Os formulários e o módulo de edição são os reais.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
const modulo=ler('meus-dados.js')
const navegador=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,390,1366]){
  const p=await navegador.newPage({viewport:{width,height:720},offline:true,locale:'pt-BR'})
  p.setDefaultTimeout(3000)
  const erros=[]
  p.on('pageerror',e=>erros.push(e.message))
  await p.route('**/*',r=>{
   const caminho=new URL(r.request().url()).pathname
   if(caminho==='/meus-dados.js')return r.fulfill({contentType:'text/javascript',body:modulo})
   if(caminho==='/estilo.css')return r.fulfill({contentType:'text/css',body:ler('estilo.css')})
   if(caminho==='/Inter.ttf')return r.fulfill({contentType:'font/ttf',body:readFileSync(new URL('../../wv/assets/Inter.ttf',import.meta.url))})
   if(caminho!=='/cliente'){erros.push(caminho);return r.abort()}
   return r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
   <link rel="stylesheet" href="/estilo.css"><div id="conta"></div><section id="cliente"></section>
   <script type="module">
    import {meusDados} from './meus-dados.js'
    const ficha=window.ficha={nome:'Ana',telefone:null,email:'ana@example.org'}
    window.email=ficha.email
    window.acoes=[]
    const negar=status=>{throw Object.assign(new Error(),{status})}
    const reautenticar=async senha=>{
     if(window.adiar)await new Promise(r=>window.retomar=r)
     if(senha!=='teste-atual')negar(400)
    }
    async function enviar(rota,body,metodo){
     if(rota==='/auth/v1/user'&&metodo==='GET')return {email:window.email,email_confirmed_at:'2025-01-02'}
     if(rota==='/auth/v1/user'&&metodo==='PUT'){
      if(body.email==='novo@example.org')acoes.push('solicitar-email')
      else if(body.password==='nova-senha-de-teste')acoes.push('senha')
      else negar(422)
      return {id:'simulado',email:window.email}
     }
     if(rota==='/rest/v1/rpc/wv_solicitar_privacidade'&&JSON.stringify(body)==='{"tipo":"acesso"}')return '12345678-1234-1234-1234-123456789012'
     if(rota!=='/rest/v1/rpc/wv_meus_dados')negar(404)
     const {acao,dados}=body
     acoes.push(acao)
     if(acao==='validar_email'&&dados.email==='duplicado@example.org')negar(409)
     if(acao==='nome')ficha.nome=dados.nome
     if(acao==='telefone')ficha.telefone=dados.telefone
     if(acao==='sincronizar_email')ficha.email=window.email
     return {...ficha}
    }
    window.limpar=meusDados({area:document.getElementById('conta'),enviar,reautenticar,sair:()=>window.saiu=true})
   </script></html>`})
  })
  await p.goto('https://wv.invalid/cliente')
  const clicar=name=>p.getByRole('button',{name,exact:true}).click()
  const editar=nome=>clicar('Editar '+nome)
  const status=p.locator('dialog [role=status]')
  const senha=texto=>p.fill('dialog [name=atual]',texto)
  const semCorte=()=>p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth)
  await clicar('Meus dados')
  await clicar('Privacidade')
  await clicar('Enviar solicitação')
  assert.match(await status.innerText(),/12345678-1234/)
  assert(await semCorte())
  await clicar('Voltar')
  await editar('nome')
  await p.fill('dialog [name=nome]','<b>Ana</b>')
  await clicar('Salvar nome')
  await p.getByText('<b>Ana</b>',{exact:true}).waitFor()
  assert.equal(await p.locator('dialog b').count(),0)
  assert(await semCorte())
  await editar('telefone')
  await p.fill('dialog [name=telefone]','(38) 99999-0001')
  await senha('teste-errado')
  await clicar('Salvar telefone')
  assert.match(await status.innerText(),/senha/i)
  assert.equal(await p.inputValue('dialog [name=atual]'),'')
  assert.equal(await p.evaluate(()=>ficha.telefone),null)
  await senha('teste-atual')
  await clicar('Salvar telefone')
  await editar('e-mail')
  assert.equal(await p.evaluate(()=>ficha.telefone),'+5538999990001')
  await p.fill('dialog [name=email]','duplicado@example.org')
  await senha('teste-atual')
  await clicar('Enviar confirmação')
  assert.equal(await p.evaluate(()=>acoes.includes('solicitar-email')),false)
  await p.fill('dialog [name=email]','novo@example.org')
  await senha('teste-atual')
  await clicar('Enviar confirmação')
  await p.waitForFunction(()=>acoes.includes('solicitar-email'))
  assert.equal(await p.evaluate(()=>ficha.email),'ana@example.org')
  await p.keyboard.press('Escape')
  await p.evaluate(()=>window.email='novo@example.org')
  await clicar('Meus dados')
  await p.waitForFunction(()=>ficha.email==='novo@example.org')
  await editar('senha')
  assert(await semCorte())
  await senha('teste-atual')
  await p.fill('dialog [name=senha]','nova-senha-de-teste')
  await p.fill('dialog [name=repetir]','incompativel-teste')
  await clicar('Salvar senha')
  assert.equal(await p.evaluate(()=>acoes.includes('senha')),false)
  await senha('teste-atual')
  await p.fill('dialog [name=repetir]','nova-senha-de-teste')
  await clicar('Salvar senha')
  await p.waitForFunction(()=>window.saiu&&acoes.includes('senha'))
  assert(await p.evaluate(()=>!sessionStorage.length&&!localStorage.length))
  await p.reload()
  await clicar('Meus dados')
  await editar('telefone')
  await p.evaluate(()=>window.adiar=true)
  await p.fill('dialog [name=telefone]','38999990001')
  await senha('teste-atual')
  await clicar('Salvar telefone')
  await p.waitForFunction(()=>!!window.retomar)
  await p.evaluate(()=>{limpar();retomar()})
  assert.equal(await p.evaluate(()=>ficha.telefone),null)
  assert.equal(await p.locator('dialog').count(),0)
  assert.deepEqual(erros,[])
  console.log(width,'px · Meus dados, nome seguro, telefone, senha incorreta, conflito de contato, e-mail confirmado, senha e saída durante edição OK')
  await p.close()
 }
 // Testa o servidor e a troca de sessão do app real sem acessar a nuvem.
 const url='https://abcdefghijklmnopqrst.supabase.co'
 const app=piloto({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0)
 try{
  await once(app,'listening')
  const base='http://127.0.0.1:'+app.address().port
  const p=await navegador.newPage({viewport:{width:390,height:800}})
  p.setDefaultTimeout(4500)
  const erros=[],saidas=[]
  const ficha={nome:'Ana',email:'ana@example.org',telefone:null}
  const user={id:'conta-teste',email:ficha.email,email_confirmed_at:'2025-01-02'}
  let versao=0,senhaAlterada=false
  p.on('pageerror',e=>erros.push(e.message))
  await p.route(url+'/**',r=>{
   const req=r.request(),path=new URL(req.url()).pathname
   const responder=(json,status=200)=>r.fulfill({headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'GET,POST,PUT'},json,status})
   if(req.method()==='OPTIONS')return responder({})
   if(path==='/auth/v1/token'){
    if(req.postDataJSON().password!=='senha-de-teste')return responder({},400)
    return responder({user,access_token:'sessao'+ ++versao})
   }
   const auth=req.headers().authorization
   if(path==='/auth/v1/logout'){saidas.push(auth);return responder({})}
   if(auth!=='Bearer sessao'+versao){erros.push('Sessão antiga');return responder({},401)}
   if(path==='/auth/v1/user'){
    if(req.method()==='PUT')senhaAlterada=req.postDataJSON().password==='outra-senha-de-teste'&&versao===3
    return responder(user)
   }
   const {acao,dados}=req.postDataJSON()
   if(acao==='catalogo')return responder({name:'WV',open:true,today:'2026-07-01',now:'08:00:00',services:[],professionals:[]})
   if(path.endsWith('/wv_meus_dados')){
    if(acao==='telefone'&&versao===2)ficha.telefone=dados.telefone
    return responder(ficha)
   }
   erros.push(path)
   return responder({},404)
  })
  await p.goto(base+'/cliente')
  await p.fill('#login [name=email]',ficha.email)
  await p.fill('#login [name=password]','senha-de-teste')
  await p.click('#login button')
  const clicar=name=>p.getByRole('button',{name,exact:true}).click()
  await clicar('Meus dados')
  await clicar('Editar telefone')
  await p.fill('dialog [name=telefone]','38999990001')
  await p.fill('dialog [name=atual]','senha-de-teste')
  await clicar('Salvar telefone')
  await clicar('Editar senha')
  assert.equal(ficha.telefone,'+5538999990001')
  await p.fill('dialog [name=atual]','senha-de-teste')
  await p.fill('dialog [name=senha]','outra-senha-de-teste')
  await p.fill('dialog [name=repetir]','outra-senha-de-teste')
  await clicar('Salvar senha')
  await p.locator('#aviso').filter({hasText:/nova senha/}).waitFor()
  assert.equal(senhaAlterada,true)
  assert.deepEqual(saidas,['Bearer sessao1','Bearer sessao2','Bearer sessao3'])
  assert.equal(await p.locator('#dados-cliente,#abrir-dados').count(),0)
  assert.deepEqual(erros,[])
  console.log('Piloto local · entrada, telefone, troca de sessão, alteração de senha e saída com autenticação simulada OK')
 }finally{app.close()}
}finally{await navegador.close()}
