import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0)
await once(server,'listening')
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 const p=await browser.newPage({viewport:{width:320,height:680}})
 const erros=[],chamadas=[]
 let liberarSaida
 const atraso=new Promise(resolve=>{liberarSaida=resolve})
 let modo='negado',sair=0
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>erros.push(e.message))
 await p.route(url+'/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
  if(req.method()==='OPTIONS')return route.fulfill({headers})
  const reply=(json,status=200)=>route.fulfill({headers,json,status})
  if(path==='/auth/v1/token')return reply({access_token:'teste'})
  if(path==='/auth/v1/logout'){sair++;if(sair===2)await atraso;return reply({})}
  chamadas.push(path)
  const {acao}=req.postDataJSON()
  if(modo==='negado')return reply({code:'42501'},403)
  if(modo==='expirou')return reply({},401)
  if(acao==='catalogo')return reply({today:'2030-02-01',now:'09:00:00',name:'WV teste',open:true,
   services:modo==='vazio'?[]:[{id:'1',name:'Corte',min:30,price:30}],
   professionals:[{id:'2',name:'Lucas',cancel:2},{id:'3',name:'Paulo',cancel:2,active:false}]})
  if(acao==='ler')return reply({bookings:modo==='historico'?[{status:'agendado',date:'2030-02-03',time:'11:00',professional:'3',service:'1',price:30,min:30}]:[]})
  return reply({times:[]})
 })
 await p.goto('http://localhost:'+server.address().port+'/cliente')
 async function entrar(){
  await p.fill('#login [name=email]','teste@example.org')
  await p.fill('#login [name=password]','teste-local')
  await p.click('#login button')
 }
 async function conferir(){
  assert.equal(await p.locator('#painel,#cliente').count(),0)
  assert.equal(await p.inputValue('#login [name=password]'),'')
  assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length))
 }
 await entrar()
 await p.getByText(/conferir seu cadastro/).waitFor()
 await conferir()
 assert.equal(sair,1)
 modo='vazio'
 await entrar()
 await p.getByText(/ainda não liberou serviços/).waitFor()
 await p.getByRole('button',{name:'Minhas reservas'}).click()
 await p.getByText(/não tem horários/).waitFor()
 await p.click('#sair')
 assert.equal(await p.inputValue('#login [name=email]'),'')
 await conferir()
 liberarSaida()
 await p.getByText('Você saiu.').waitFor()
 await conferir()
 assert.equal(sair,2)
 modo='historico'
 await entrar()
 await p.locator('#cli-barbeiro').waitFor()
 assert.doesNotMatch(await p.locator('#cli-barbeiro').innerText(),/Paulo/)
 await p.getByRole('button',{name:'Minhas reservas'}).click()
 await p.getByText('Paulo',{exact:true}).waitFor()
 assert.equal(await p.getByRole('button',{name:'Remarcar'}).count(),0)
 assert(await p.getByRole('button',{name:'Cancelar reserva'}).isVisible())
 await p.click('#sair')
 await p.getByText('Você saiu.').waitFor()
 console.log('Barbeiro inativo fora de novas reservas, nome e cancelamento mantidos na reserva anterior OK')
 for(const motivo of ['expirou','negado']){
 modo='vagas'
 await entrar()
 await p.getByText(/horários livres.*outro dia/i).waitFor()
 modo=motivo
 await p.getByRole('button',{name:'Minhas reservas'}).click()
 await p.getByText(/sessão expirou/).waitFor()
 await conferir()
 }
 assert(chamadas.length>0&&chamadas.every(path=>path==='/rest/v1/rpc/wv_autoatendimento'))
 assert.deepEqual(erros,[])
 console.log('320 px · simulação de conta sem vínculo, catálogo vazio, lista vazia, dia lotado, saída com atraso, sessão expirada e revogação OK')
}finally{await browser.close();server.close()}
