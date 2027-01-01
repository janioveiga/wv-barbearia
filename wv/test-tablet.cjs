const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const html=fs.readFileSync(process.argv[2]||'WV-Tablet.html','utf8')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
 const fotos=[]
 for(const [width,height] of [[600,960],[768,1024],[820,1180],[1024,1366]]){
  const p=await b.newPage({viewport:{width,height},offline:true,hasTouch:true,isMobile:true,locale:'pt-BR',reducedMotion:'reduce'})
  const erros=[]
  p.on('pageerror',e=>erros.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))erros.push(r.url())})
  p.setDefaultTimeout(4000)
  await p.setContent(html)
  await p.evaluate(()=>document.fonts.ready)
  const foto=async(titulo,texto)=>{
   if(width!==820||!process.argv[3])return
   await p.evaluate(()=>scrollTo(0,0))
   const imagem=await p.screenshot({type:'jpeg',quality:90})
   fotos.push('<section><h1>'+titulo+'</h1><p>'+texto+'</p><img src="data:image/jpeg;base64,'+imagem.toString('base64')+'"></section>')
  }
  const nav=name=>p.locator('nav').getByRole('button',{name,exact:true}).tap()
  const girar=async(sel)=>{
   const atual=await p.locator(sel).first().innerText()
   for(const tela of [{width:height,height:width},{width,height}]){
    await p.setViewportSize(tela)
    await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
    assert.equal(await p.locator(sel).first().innerText(),atual)
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&innerWidth===visualViewport.width))
   }
  }
  const resumo=p.locator('#ensaioWV summary')
  await foto('01 / Hoje','WV Barbearia   ·   Prévia estática com dados fictícios. No HTML, toque em Abrir roteiro para registrar sua avaliação.')
  await resumo.tap()
  await p.locator('#ensaioWV select').first().selectOption('Funcionou')
  await girar('#ensaioWV output')
  await resumo.tap()
  await nav('Agenda')
  await p.locator('.agendaDays button[data-day="1"]').tap()
  await girar('.agendaDays [aria-pressed=true]')
  await foto('02 / Agenda','Escolha outro dia e gire o tablet. Confira se a data selecionada acompanha a rotação.')
  await nav('Clientes')
  await p.locator('#eqList button').first().tap()
  await girar('dialog[open]')
  await foto('03 / Clientes','Toque em um nome para consultar a ficha. Use somente os exemplos da demonstração.')
  await p.keyboard.press('Escape')
  await nav('Métricas')
  await p.locator('.periods').getByText('Semana',{exact:true}).tap()
  await girar('.periods [aria-pressed=true]')
  await foto('04 / Métricas','Alterne entre hoje, semana e mês. Confira se os valores e as legendas estão legíveis.')
  await nav('Ajustes')
  await nav('Feedback')
  await p.locator('.themeSwitch').tap()
  const perfil=p.locator('.profile select')
  await perfil.selectOption('Barbeiro')
  await nav('Métricas')
  await girar('.periods [aria-pressed=true]')
  await foto('05 / Barbeiro','No seletor de perfil, troque Dono por Barbeiro para consultar os resultados do profissional.')
  await perfil.selectOption('Cliente')
  await p.getByLabel('Escolher barbeiro').selectOption('lucas')
  await p.locator('.cli-days button').nth(1).tap()
  await p.locator('.firstSlot').tap()
  await girar('.cli-review')
  await foto('06 / Reserva','Escolha Cliente e selecione um horário. A confirmação é simulada. Nenhum atendimento real será criado.')
  for(const name of ['Entrar e revisar reserva','E-mail','Verificar com 482 619','Confirmar reserva'])
    await p.getByRole('button',{name,exact:true}).tap()
  assert.match(await p.innerText('.cli-booking'),/Lucas/)
  await resumo.tap()
  assert.equal(await p.innerText('#ensaioWV output'),'1 de 5')
  await p.locator('#ensaioWV select').last().selectOption('Revisar')
  assert.match(await p.inputValue('#ensaioWV textarea'),/Agenda — Funcionou[\s\S]+Reserva — Revisar/)
  assert.deepEqual(erros,[])
  console.log(width,height,'OK')
  await p.close()
 }
 if(process.argv[3]){
  const doc=await b.newPage()
  await doc.setContent('<meta charset=utf-8><style>@page{size:A4;margin:12mm}body{margin:0;font:11pt/1.4 Arial}section+section{break-before:page}h1{font-size:18pt;margin:0}p{margin:2mm 0 5mm}img{display:block;width:164mm;margin:auto}</style>'+fotos.join(''))
  await doc.pdf({path:process.argv[3],preferCSSPageSize:true})
 }
 }finally{await b.close()}
})()
