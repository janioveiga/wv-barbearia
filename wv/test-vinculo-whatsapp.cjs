// Apenas no Chromium local. A ponte e a confirmação pelo celular são simuladas.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/painel.html','utf8')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,768,1366]){
   const page=await browser.newPage({viewport:{width,height:812},locale:'pt-BR',reducedMotion:'reduce'})
   page.setDefaultTimeout(2500)
   const erros=[]
   page.on('pageerror',e=>erros.push(e.message))
   await page.setContent(html)
   await page.evaluate(width=>{
    role=[390,1366].includes(width)?'Dono':'Barbeiro'
    gestaoAtiva=role==='Dono'
    profissional='Exemplo'
    theme=[390,768].includes(width)?'light':'dark'
    applyTheme()
    window.pedidos=[]
    window.erro=503
    window.estado={ativo:false,final:null,pendente:false}
    consultarEquipe=async(recurso,acao,dados)=>{
     pedidos.push({recurso,acao,dados})
     if(erro)return {status:erro}
     if(acao==='iniciar')estado.pendente=true
     if(acao==='cancelar')estado.pendente=false
     if(acao==='revogar')estado={ativo:false,final:null,pendente:false}
     return {status:200,resultado:acao==='iniciar'?{...estado,codigo:'01234567'}:{...estado}}
    }
    avisosAtivos=false
    go(4)
   },width)
   const painel=page.locator('#cfgVinculo')
   const clicar=name=>painel.getByRole('button',{name,exact:true}).click()
   const largura=async()=>assert(await painel.evaluate(s=>s.scrollWidth<=s.clientWidth+1&&document.body.scrollWidth<=innerWidth))
   assert.equal(await painel.count(),0)
   assert.deepEqual(await page.evaluate(()=>pedidos),[])
   await page.evaluate(()=>{vinculoWhatsApp=true;render()})
   assert.equal(await painel.count(),1)
   await page.evaluate(()=>{erro=0})
   await clicar('Tentar de novo')
   await clicar('Vincular número')
   const telefone=painel.getByLabel('Telefone com DDD')
   await telefone.fill('123')
   await clicar('Gerar código')
   assert.equal(await page.evaluate(()=>pedidos.length),2)
   assert.match(await painel.innerText(),/Confira/)
   await largura()
   await telefone.fill('(38) 99999-0188')
   await clicar('Gerar código')
   assert.deepEqual(await page.evaluate(()=>pedidos.at(-1)),{recurso:'meuWhatsApp',acao:'iniciar',dados:{telefone:'5538999990188'}})
   assert.match(await painel.innerText(),/Vincular 01234567/)
   assert.doesNotMatch(await painel.innerText(),/99999/)
   assert(await page.evaluate(()=>emEdicao()))
   await largura()
   await clicar('Verificar vínculo')
   assert.match(await painel.innerText(),/Vincular 01234567/)
   await clicar('Cancelar código')
   assert.doesNotMatch(await painel.innerText(),/01234567/)
   await clicar('Vincular número')
   await telefone.fill('+55 38 99999-0188')
   await clicar('Gerar código')
   await page.evaluate(()=>{estado={ativo:true,final:'0188',pendente:false}})
   await clicar('Verificar vínculo')
   assert.match(await painel.innerText(),/0188/)
   assert.doesNotMatch(await painel.innerText(),/01234567/)
   await clicar('Desvincular')
   await largura()
   await clicar('Manter')
   assert(!await page.evaluate(()=>pedidos.some(p=>p.acao==='revogar')))
   await clicar('Desvincular')
   await clicar('Confirmar desvínculo')
   assert.equal(await page.evaluate(()=>pedidos.at(-1).acao),'revogar')
   await clicar('Vincular número')
   await telefone.fill('38999990188')
   await clicar('Gerar código')
   await page.evaluate(()=>{go(0);go(4)})
   assert.doesNotMatch(await painel.innerText(),/01234567/)
   await clicar('Cancelar código')
   assert.deepEqual(erros,[])
   console.log(width,'px · acesso opcional, código, DDD, confirmação, cancelamento e revogação simulados OK')
   await page.close()
  }
 }finally{await browser.close()}
})()
