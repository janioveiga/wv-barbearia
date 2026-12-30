const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/index.html','utf8')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,768,1366]){
   const p=await browser.newPage({viewport:{width,height:844},locale:'pt-BR',reducedMotion:'reduce'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.setContent(html)
   await p.evaluate(()=>{
    go(3);metPeriod='Hoje'
    Object.assign(settings,{start:600,end:660,week:null})
    blocks.splice(0,blocks.length,{day:0,start:630,end:649})
    const visit={day:0,time:'09:30',min:60,prep:0,price:80,status:'Concluído',service:0,clientId:1}
    bookings.splice(0,bookings.length,visit,{...visit,time:'10:49',status:'Faltou'},{...visit,time:'10:49',status:'Cancelado'})
    render()
   })
   const report=p.locator('details.report').filter({hasText:'Ocupação por horário'})
   await report.locator('summary').click()
   const total=()=>report.locator('.between b').first().innerText()
   assert.equal(await total(),'73%')
   assert.deepEqual(await report.locator('.barRow b').allTextContents(),['73%'])
   assert.match(await report.innerText(),/30 de 41 minutos/)
   assert.match(await p.locator('.serviceTotals').textContent(),/Total1R\$\s*80$/)
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   const result=await p.evaluate(()=>{
    settings.start=555;settings.end=675
    blocks.splice(0,blocks.length,{day:0,start:590,end:610},{day:0,start:600,end:615})
    const visits=[{day:0,time:'09:30',min:60,prep:5},{day:0,time:'10:25',min:10,prep:0},{day:0,time:'11:05',min:5,prep:19}]
    const today=metOccupancy(0,0,visits)
    const week=Array(7).fill(null)
    week[dateAt(-2).getDay()]={start:540,end:600}
    setShiftHistory([{date:metDateValue(-2),start:540,end:600,week}])
    const combined=metOccupancy(-3,0,[...visits,{...visits[0],day:-1},{...visits[0],day:-3}])
    metPeriod='Dia';metDay=-1;render()
    return {today,combined,free:availableMinutes(0)}
   })
   assert.equal(result.free,95)
   assert.deepEqual(result.today.hours.map(h=>[h.used,h.total]),[[20,35],[20,45],[10,15]])
   assert.equal(result.today.used,50)
   assert.equal(result.today.total,95)
   assert.equal(result.combined.used,50)
   assert.equal(result.combined.total,155)
   assert.equal(result.combined.missing,1)
   assert.equal(await total(),'—')
   await p.evaluate(()=>{metDay=-3;render()})
   assert.match(await report.textContent(),/sem histórico de escala/i)
   assert.deepEqual(errors,[])
   await p.close()
  }
  const panel=await browser.newPage()
  await panel.route('**/*',r=>r.abort())
  await panel.setContent(require('node:fs').readFileSync(__dirname+'/painel.html','utf8'))
  const coverage=await panel.evaluate(()=>{
   setShiftHistory([])
   const visits=[{day:-1,time:'10:00',min:25,prep:5}]
   const unknown=metOccupancy(-1,-1,visits)
   setShiftHistory([{date:metDateValue(-1),start:600,end:660}])
   const partial=metOccupancy(-2,-1,visits)
   return [unknown.missing,unknown.total,partial.missing,partial.used,partial.total,metOccupancyDetails(partial,2)]
  })
  assert.deepEqual(coverage.slice(0,5),[1,0,1,30,60])
  assert.match(coverage[5],/Ocupação parcial.*1 de 2 dias/)
  console.log('Ocupação, receita, pausas, preparo, folgas e cobertura histórica OK em 320, 390, 768 e 1366 px')
 }finally{await browser.close()}
})()
