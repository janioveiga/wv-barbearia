import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,{avisos:true})
await once(server,'listening')
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [320,390,1366]){
  const p=await browser.newPage({viewport:{width,height:780},locale:'pt-BR'})
  p.setDefaultTimeout(4000)
  const erros=[],alteracoes=[]
  let enabled=false,available=true,falha=false,reservado=false
  p.on('pageerror',e=>erros.push(e.message))
  await p.route(url+'/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   if(req.method()==='OPTIONS')return route.fulfill({headers})
   const reply=(json,status=200)=>route.fulfill({headers,json,status})
   if(path==='/auth/v1/token')return reply({access_token:'teste'})
   assert.equal(req.headers().authorization,'Bearer teste')
   const {acao,dados}=req.postDataJSON()
   if(path==='/rest/v1/rpc/wv_lembretes'){
    if(acao==='salvar'){
     assert.deepEqual(Object.keys(dados),['enabled'])
     assert.equal(typeof dados.enabled,'boolean')
     alteracoes.push(dados.enabled)
     if(falha)return reply({},503)
     enabled=dados.enabled
    }else{
     assert.equal(acao,'ler')
     assert.deepEqual(dados,{})
    }
    return reply({available,enabled})
   }
   assert.equal(path,'/rest/v1/rpc/wv_autoatendimento')
   if(acao==='catalogo')return reply({today:'2030-01-05',now:'08:00:00',name:'WV teste',open:true,
    services:[{id:'1',name:'Corte',min:30,price:30}],professionals:[{id:'2',name:'Lucas',cancel:2}]})
   if(acao==='vagas')return reply({times:['15:00']})
   if(acao==='criar'){
    assert(!Object.hasOwn(dados,'enabled'))
    reservado=true
   }
   return reply({bookings:reservado?[{status:'agendado',date:'2030-01-05',time:'15:00',professional:'2',service:'1',price:30,min:30}]:[]})
  })
  await p.goto('http://127.0.0.1:'+server.address().port+'/cliente')
  await p.fill('#login [name=email]','pessoa@example.org')
  await p.fill('#login [name=password]','simulado')
  await p.click('#login button')
  const botao=name=>p.getByRole('button',{name,exact:true})
  const largura=async()=>assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await botao('15:00').click()
  await botao('Confirmar reserva').click()
  await p.getByText('Reserva confirmada.').waitFor()
  assert(reservado)
  assert.deepEqual(alteracoes,[])
  const ativar=botao('Ativar lembretes'),desativar=botao('Desativar lembretes')
  await ativar.waitFor()
  await largura()
  const painel=p.locator('.cli-lembrete')
  assert.match(await painel.innerText(),/15 minutos/)
  assert.match(await painel.innerText(),/piloto/i)
  await ativar.focus()
  await p.keyboard.press('Enter')
  await desativar.waitFor()
  assert.deepEqual(alteracoes,[true])
  await botao('Agendar').click()
  await botao('Minhas reservas').click()
  await desativar.waitFor()
  falha=true
  await desativar.click()
  await botao('Conferir preferência').waitFor()
  await botao('Remarcar').waitFor()
  await largura()
  falha=false
  await botao('Conferir preferência').click()
  await desativar.click()
  await ativar.waitFor()
  assert.deepEqual(alteracoes,[true,false,false])
  assert.equal(enabled,false)
  available=false
  await botao('Minhas reservas').click()
  await painel.getByText(/telefone verificado/).waitFor()
  assert.equal(await ativar.count(),0)
  await botao('Remarcar').waitFor()
  await largura()
  assert.deepEqual(erros,[])
  console.log(width,'px · reserva sem adesão, consentimento por teclado, releitura, falha, revogação e telefone sem verificação OK')
  await p.close()
 }
}finally{await browser.close();server.close()}
