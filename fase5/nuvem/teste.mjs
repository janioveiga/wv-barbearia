import {strict as assert} from 'node:assert'
import {iniciar} from './servidor.mjs'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
const config={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_apenas_teste'}
assert.throws(()=>iniciar({...config,SUPABASE_PUBLISHABLE_KEY:'sb_secret_invalida'},0))
assert.throws(()=>iniciar({...config,SUPABASE_URL:'http://localhost'},0))
const server=iniciar(config,0)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const width of [360,1366]){
 const p=await browser.newPage({viewport:{width,height:800}})
 const chamadas=[],erros=[]
 p.on('pageerror',err=>erros.push(err.message))
 let dados={start:540,end:1140,step:10,prep:5,lead:0,cancel:2},expirou=false
 await p.route(config.SUPABASE_URL+'/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
  if(req.method()==='OPTIONS')return r.fulfill({headers})
  chamadas.push(path)
  assert.equal(req.headers().apikey,config.SUPABASE_PUBLISHABLE_KEY)
  if(path==='/auth/v1/token')return r.fulfill({headers,json:{access_token:'token-ficticio'}})
  assert.equal(req.headers().authorization,'Bearer token-ficticio')
  if(expirou)return r.fulfill({headers,status:401,json:{}})
  if(path==='/rest/v1/rpc/wv_meu_perfil')return r.fulfill({headers,json:{unidade:'u',profissional:'p',nome:'Lucas',dono:width===360}})
  const respostas={wv_clientes:{clients:[]},wv_agenda:{bookings:[]},wv_servicos:{services:[]},wv_pausas:{blocks:[]},wv_estado:{open:true,expenses:[],goal:12000}}
  const resposta=respostas[path.split('/').at(-1)]
  if(resposta)return r.fulfill({headers,json:resposta})
  if(path==='/rest/v1/rpc/wv_salvar_turno')dados=req.postDataJSON().dados
  return r.fulfill({headers,json:dados})
 })
 const url='http://127.0.0.1:'+server.address().port
 await p.goto(url)
 await p.fill('[name=email]','teste@example.org')
 await p.fill('[name=password]','ficticio')
 await p.click('#login button')
 const f=p.frameLocator('#painel')
 const click=name=>f.getByRole('button',{name,exact:true}).click({timeout:5000})
 await click('Ajustes')
 await click('Editar turno')
 assert.equal(await f.locator('[name=step]').evaluate(n=>n.readOnly),width!==360)
 await f.locator('[name=prep]').fill('19')
 await click('Salvar horários')
 await f.locator('#sheet').waitFor({state:'hidden',timeout:4000})
 assert.equal(dados.prep,19)
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&!localStorage.length&&!sessionStorage.length))
 expirou=true
 await click('Editar turno')
 await click('Salvar horários')
 await p.waitForSelector('#login:visible',{timeout:4000})
 assert.equal(await p.inputValue('[name=password]'),'')
 assert.deepEqual(erros,[])
 assert.deepEqual(chamadas.map(c=>c.split('/').at(-1)).filter(x=>['token','wv_meu_perfil','wv_turno','wv_salvar_turno'].includes(x)),['token','wv_meu_perfil','wv_turno','wv_salvar_turno','wv_salvar_turno'])
 console.log(width,'px · Supabase simulado · entrada, perfil, turno, gravação, expiração e largura OK')
 await p.close()
 }
}finally{await browser.close();server.close()}
