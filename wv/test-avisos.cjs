// Teste sem tráfego externo. A ponte do piloto simula uma sessão de equipe por página.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const html=readFileSync(__dirname+'/painel.html','utf8')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,960,1366]){
   const p=await b.newPage({viewport:{width,height:812},locale:'pt-BR',reducedMotion:'reduce'})
   p.setDefaultTimeout(2500)
   const erros=[]
   p.on('pageerror',e=>erros.push(e.message))
   await p.setContent(html)
   await p.evaluate(width=>{
    role=width===390||width===1366?'Dono':'Barbeiro'
    gestaoAtiva=role==='Dono'
    profissional='Exemplo'
    theme=width===390||width===960?'light':'dark'
    applyTheme()
    window.pedidos=[]
    window.falha=true
    window.preferencias={alerts:false,summary:false,reminder:false,minutes:15,morning:480}
    consultarEquipe=async(recurso,acao,dados)=>{
     pedidos.push({recurso,acao,dados})
     if(falha)return {status:503}
     if(acao==='salvar')preferencias=dados
     return {status:200,resultado:{...preferencias}}
    }
    avisosAtivos=false
    go(4)
   },width)
   const painel=p.locator('#cfgAvisos')
   const campo=n=>painel.locator('[name="'+n+'"]')
   const salvar=painel.getByRole('button',{name:'Salvar preferências'})
   assert.equal(await painel.count(),0)
   assert.deepEqual(await p.evaluate(()=>pedidos),[])
   await p.evaluate(()=>{avisosAtivos=true;render()})
   assert.equal(await painel.count(),1,'Painel de avisos esperado no piloto')
   await p.evaluate(()=>{falha=false})
   await painel.getByRole('button',{name:'Tentar de novo'}).click()
   assert.match(await painel.innerText(),/piloto/i)
   for(const tipo of ['reminder','summary','alerts'])assert(!await campo(tipo).isChecked())
   assert(!await campo('minutes').isVisible())
   assert(!await campo('morning').isVisible())
   for(const tipo of ['reminder','summary','alerts'])await campo(tipo).check()
   assert.equal(await campo('minutes').inputValue(),'15')
   assert.equal(await campo('morning').inputValue(),'08:00')
   await campo('minutes').fill('121')
   await salvar.click()
   assert.equal(await p.evaluate(()=>pedidos.length),2)
   await campo('minutes').fill('19')
   await campo('morning').fill('07:35')
   assert(await p.evaluate(()=>{document.activeElement.blur();return emEdicao()}))
   await p.evaluate(()=>{render();falha=true})
   assert.equal(await campo('morning').inputValue(),'07:35')
   assert.equal(await campo('minutes').inputValue(),'19')
   await salvar.click()
   assert.match(await painel.innerText(),/tente de novo/i)
   await p.evaluate(()=>{falha=false})
   await salvar.click()
   const esperado={alerts:true,summary:true,reminder:true,minutes:19,morning:455}
   assert.deepEqual(await p.evaluate(()=>pedidos.at(-1)),{recurso:'avisos',acao:'salvar',dados:esperado})
   await p.evaluate(()=>{go(0);go(4)})
   assert.equal(await campo('minutes').inputValue(),'19')
   assert.equal(await campo('morning').inputValue(),'07:35')
   assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&$('cfgAvisos').scrollWidth<=$('cfgAvisos').clientWidth+1))
   await campo('minutes').fill('25')
   await painel.getByRole('button',{name:'Descartar'}).click()
   assert.equal(await campo('minutes').inputValue(),'19')
   assert.equal(await p.evaluate(()=>emEdicao()),false)
   assert.deepEqual(erros,[])
   console.log(width,'px · avisos no piloto, erro de leitura e gravação, limites, rascunho, persistência simulada e largura OK')
   await p.close()
  }
 }finally{await b.close()}
})()
