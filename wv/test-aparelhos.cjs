// Dois navegadores isolados. A ponte simula o PostgreSQL e rejeita versões antigas.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const html=readFileSync(__dirname+'/painel.html','utf8')
const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const reserva={id:'r',client:'c',service:'s',name:'Maria',date:hoje,time:'00:00',min:30,prep:0,price:40,status:'agendado',version:'v1',paid:false}
let atrasar,conflitos=0,gravacoes=0,erro=false,recebidas=0
const turno={start:0,end:1410,step:10,prep:0,lead:0,cancel:2}
async function aparelho(browser,width){
 const p=await browser.newPage({viewport:{width,height:750},locale:'pt-BR'})
 p.setDefaultTimeout(4500)
 await p.addInitScript(()=>{
  const original=window.setInterval
  window.setInterval=(fn,ms,...args)=>{
   if(ms===90000)window.rodarPeriodo=fn
   return original(fn,ms,...args)
  }
 })
 await p.exposeFunction('api',({recurso,acao,dados})=>{
  recebidas++
  if(erro&&recurso==='pausas')return {status:503}
  if(recurso==='agenda'&&acao==='ler'&&atrasar){
   const snapshot=structuredClone(reserva)
   return new Promise(resolve=>atrasar(()=>resolve({status:200,resultado:{bookings:[snapshot]}})))
  }
  if(recurso==='agenda'&&acao==='alterar'){
   if(reserva.version!==dados.version){conflitos++;return {status:409}}
   reserva.status=dados.status
   reserva.version='v'+(++gravacoes+1)
   reserva.paid=dados.paid
  }
  const respostas={
   turno,agenda:{bookings:[reserva]},pausas:{blocks:[]},
   servicos:{services:[{id:'s',name:'Corte',price:40,min:30}]},
   estado:{open:true,goal:400,expenses:[]},clientes:{clients:[{id:'c',name:'Maria',contact:'m@example.org'}]}
  }
  assert(Object.hasOwn(respostas,recurso),recurso)
  return {status:200,resultado:respostas[recurso]}
 })
 await p.route('https://wv.test/**',r=>r.fulfill({contentType:'text/html',body:r.request().url().includes('/painel')?html:
  `<script>addEventListener('message',e=>{
   const porta=e.ports[0]
   porta.onmessage=async({data})=>porta.postMessage({id:data.id,...await api(data)})
   porta.postMessage({dono:false})
  })</script><iframe src="/painel#simulado" style="width:100%;height:100%"></iframe>`}))
 await p.goto('https://wv.test/')
 const f=p.frames().find(x=>x.url().includes('painel'))
 await f.locator('.nextVisit').waitFor()
 return {p,f}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  const a=await aparelho(browser,390),b=await aparelho(browser,1350)
  const focar=f=>f.evaluate(()=>dispatchEvent(new Event('focus')))
  const aguardar=(f,v)=>f.waitForFunction(ver=>bookings[0].version===ver,v)
  // A inicia a correção em um diálogo. B finaliza primeiro.
  await a.f.evaluate(()=>detail(bookings[0].id))
  await b.f.evaluate(()=>localUpdate(bookings[0],'Concluído',true))
  await aguardar(b.f,'v2')
  await focar(a.f)
  await a.f.waitForTimeout(500)
  assert.equal(await a.f.evaluate(()=>bookings[0].version),'v1')
  await a.f.evaluate(()=>localUpdate(bookings[0],'Faltou',false))
  assert.equal(conflitos,1)
  assert.equal(gravacoes,1)
  assert.equal(await a.f.evaluate(()=>bookings[0].status),'Concluído')
  // Uma edição em andamento não perde texto nem troca a versão sob o formulário.
  await a.f.evaluate(()=>eqNew())
  await a.f.fill('#eqName','Rascunho')
  await b.f.evaluate(()=>localUpdate(bookings[0],'Agendado',false))
  await focar(a.f)
  await a.f.waitForTimeout(500)
  assert.equal(await a.f.inputValue('#eqName'),'Rascunho')
  assert.equal(await a.f.evaluate(()=>bookings[0].version),'v2')
  await a.f.evaluate(()=>closeModal())
  await aguardar(a.f,'v3')
  await b.f.evaluate(()=>localUpdate(bookings[0],'Faltou',false))
  erro=true
  const antes=recebidas
  await focar(a.f)
  await a.f.waitForTimeout(900)
  assert(recebidas>antes)
  assert.equal(await a.f.evaluate(()=>bookings[0].version),'v3')
  erro=false
  await a.p.context().setOffline(true)
  await a.f.locator('#aviso-rede').waitFor()
  await a.p.context().setOffline(false)
  await aguardar(a.f,'v4')
  assert.equal(await a.f.evaluate(()=>bookings[0].status),'Faltou')
  await b.f.evaluate(()=>localUpdate(bookings[0],'Agendado',false))
  await a.f.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await aguardar(a.f,'v5')
  await b.f.evaluate(()=>localUpdate(bookings[0],'Faltou',false))
  await a.f.evaluate(()=>rodarPeriodo())
  await aguardar(a.f,'v6')
  // A resposta antiga da tela de consulta chega depois de uma gravação confirmada.
  const suspensa=new Promise(resolve=>atrasar=resolve)
  const leitura=a.f.evaluate(()=>atualizarPainel())
  const liberar=await suspensa
  atrasar=null
  await a.f.evaluate(()=>localUpdate(bookings[0],'Agendado',false))
  await aguardar(a.f,'v7')
  liberar()
  await leitura
  assert.equal(await a.f.evaluate(()=>bookings[0].version),'v7')
  assert.equal(gravacoes,6)
  console.log('Dois contextos Chromium · conflito de versão, resposta antiga descartada, rascunho, falha parcial, retorno à aba, consulta periódica e reconexão sem reenvio OK')
 }finally{await browser.close()}
})()
