// Chromium local e respostas simuladas. Nenhum envio à Meta.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/painel.html','utf8')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,768,960,1366]){
   const p=await browser.newPage({viewport:{width,height:820},locale:'pt-BR',reducedMotion:'reduce'})
   p.setDefaultTimeout(2500)
   const erros=[]
   p.on('pageerror',e=>erros.push(e.message))
   await p.setContent(html)
   await p.evaluate(w=>{
    role='Dono'
    theme=[390,960].includes(w)?'light':'dark'
    applyTheme()
    window.pedidos=[]
    window.falha=true
    window.dadosTeste={tetoCentavos:0,tarifaCentavos:0,usadoCentavos:123,quantidade:4,limiteMensal:0,restantes:0,incompleto:false}
    consultarEquipe=async(recurso,acao,dados)=>{
     if(acao==='ler')return {status:200,resultado:{alerts:false,summary:false,reminder:false,minutes:15,morning:480}}
     pedidos.push({recurso,acao,dados})
     if(falha)return {status:503}
     if(acao==='definir_orcamento')Object.assign(dadosTeste,dados)
     return {status:200,resultado:{...dadosTeste}}
    }
    avisosAtivos=true
    go(4)
   },width)
   const area=p.locator('#cfgOrcamento')
   const teto=area.locator('[name=tetoCentavos]'),tarifa=area.locator('[name=tarifaCentavos]')
   const click=name=>area.getByRole('button',{name,exact:true}).click()
   const largura=async()=>assert(await area.evaluate(s=>document.body.scrollWidth<=innerWidth&&s.scrollWidth<=s.clientWidth+1))
   assert.equal(await area.count(),0)
   await p.evaluate(()=>{orcamentoWhatsApp=true;role='Barbeiro';render()})
   assert.equal(await area.count(),0)
   await p.evaluate(()=>{avisosAtivos=false;role='Dono';render()})
   assert.equal(await area.count(),0)
   assert.deepEqual(await p.evaluate(()=>pedidos),[])
   await p.evaluate(()=>{avisosAtivos=true;render()})
   assert.equal(await area.count(),1)
   await p.evaluate(()=>{falha=false})
   await click('Tentar de novo')
   assert.match(await area.innerText(),/bloqueados/i)
   assert.match(await area.innerText(),/1,23/)
   await largura()
   for(const valor of ['50,01','1,001','-1','1e1','']){
    await teto.fill(valor)
    await click('Salvar limite')
    assert.match(await area.locator('output').innerText(),/50/)
   }
   assert.equal(await p.evaluate(()=>pedidos.length),2)
   await teto.fill('50,00')
   await tarifa.fill('0,29')
   assert(await p.evaluate(()=>{document.activeElement.blur();return emEdicao()}))
   await p.evaluate(()=>{render();falha=true})
   assert.equal(await tarifa.inputValue(),'0,29')
   await click('Salvar limite')
   assert.match(await area.innerText(),/tente de novo/i)
   assert.equal(await teto.inputValue(),'50,00')
   await p.evaluate(()=>{falha=false;dadosTeste.limiteMensal=100;dadosTeste.restantes=96;dadosTeste.entregues=2;dadosTeste.falhas=1})
   await click('Salvar limite')
   assert.deepEqual(await p.evaluate(()=>pedidos.at(-1)),{recurso:'avisos',acao:'definir_orcamento',dados:{tetoCentavos:5000,tarifaCentavos:29}})
   assert.match(await area.innerText(),/96/)
   assert.match(await area.innerText(),/2 entregues.*1 falha confirmada/)
   await p.evaluate(()=>{go(0);go(4)})
   assert.equal(await tarifa.inputValue(),'0,29')
   await teto.fill('0')
   await click('Descartar')
   assert.equal(await teto.inputValue(),'50,00')
   await teto.fill('0')
   await click('Salvar limite')
   assert.match(await area.innerText(),/pausados/i)
   await p.evaluate(()=>{dadosTeste.incompleto=true;render()})
   assert.match(await area.innerText(),/sem tarifa/i)
   await largura()
   assert.deepEqual(erros,[])
   await p.close()
   console.log(width,'px · acesso, limite mensal, centavos, rascunho, falhas e pausa OK')
  }
 }finally{await browser.close()}
})()
