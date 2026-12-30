import {piloto} from './piloto.mjs'
import {once} from 'node:events'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
import assert from 'node:assert/strict'
const url='https://abcdefghijklmnopqrst.supabase.co'
const app=piloto({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0)
await once(app,'listening')
const base='http://127.0.0.1:'+app.address().port
const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const modo of ['normal','ocupado','preco','concorrencia']){
  const p=await b.newPage({viewport:{width:modo==='normal'?320:390,height:820}})
  p.setDefaultTimeout(3000)
  let gravacoes=0
  const erros=[]
  p.on('pageerror',e=>erros.push(e.message))
  await p.route(url+'/**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname
   const resp=(json,status=200)=>r.fulfill({headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'apikey,authorization,content-type'},json,status})
   if(req.method()==='OPTIONS')return resp({})
   if(path==='/auth/v1/token')return resp({access_token:'simulado'})
   const anon=path.endsWith('wv_vagas_publicas')
   assert.equal(req.headers().authorization,anon?undefined:'Bearer simulado')
   const {acao,dados}=req.postDataJSON()
   if(acao==='catalogo')return resp({name:'WV',open:false,today:'2026-12-01',now:'07:00:00',services:[{id:'s',name:'Corte',min:30,price:!anon&&modo==='preco'?60:45}],professionals:[{id:'p',name:'Beto',cancel:2}]})
   if(acao==='vagas')return resp({times:!anon&&modo==='ocupado'?[]:['14:00']})
   assert(!anon)
   assert.equal(acao,'criar')
   assert.equal(dados.time,'14:00');assert.equal(dados.professional,'p')
   gravacoes++
   return modo==='concorrencia'?resp({code:'23P01'},409):resp({bookings:[]})
  })
  await p.goto(base+'/cliente')
  await p.click('#consultar-vagas')
  await p.selectOption('#cli-barbeiro','p')
  await p.locator('#cli-vagas button').first().click()
  await p.click('.cli-principal')
  await p.fill('#login [name=email]','teste@example.org')
  await p.fill('#login [name=password]','exemplo-local')
  await p.click('#login button')
  if(['normal','concorrencia'].includes(modo)){
   const confirmar=p.getByRole('button',{name:'Confirmar reserva'})
   await confirmar.waitFor()
   assert.equal(gravacoes,0)
   assert.match(await p.locator('.cli-resumo').innerText(),/Beto/)
   await confirmar.click()
   await p.locator('#cli-aviso').filter({hasText:modo==='normal'?/confirmada/:/mudou/}).waitFor()
   assert.equal(gravacoes,1)
  }else{
   await p.locator('#cli-aviso').filter({hasText:/mudou|disponível/}).waitFor()
   assert.equal(gravacoes,0)
   assert.equal(await p.inputValue('#cli-barbeiro'),'p')
  }
  assert.deepEqual(erros,[])
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('OK | Consulta pública, entrada e nova conferência · '+modo)
  await p.close()
 }
}finally{await b.close();app.close()}
