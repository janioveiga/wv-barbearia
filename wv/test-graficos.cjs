const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/index.html','utf8')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,768,1366]){
   const p=await browser.newPage({viewport:{width,height:844},locale:'pt-BR',timezoneId:'Asia/Tokyo',reducedMotion:'reduce'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.clock.setFixedTime(new Date('2026-04-01T01:15:00Z'))
   await p.setContent(html)
   await p.evaluate(()=>{go(3);metPeriod='Hoje';bookings.splice(0);metExpenses.splice(0);render()})
   assert.equal(await p.evaluate(()=>metDateValue(0)),'2026-03-31')
   const count=()=>p.locator('.metPizza svg').count()
   const label=async selector=>(await p.locator(selector).innerText()).replace(/\s/g,'')
   assert.equal(await count(),0)
   await p.evaluate(()=>{
    seed(0,'09:00',0,0,'Concluído');bookings[0].paid=false
    settings.start=660
    metExpenses.push({category:'Produtos',amount:9,item:'Creme',day:0})
    render()
   })
   assert.equal(await count(),2)
   await p.getByText('Serviços realizados',{exact:true}).click()
   assert.match(await label('.serviceTotals tfoot'),/Total1R\$45/)
   assert.equal(await label('.metBalance .metGood'),'R$36')
   assert.equal(await label('.metRevenue .metBad'),'-R$9')
   assert.match(await label('.metBalance ul'),/Lucro80%R\$36Despesas20%R\$9/)
   assert.match(await p.locator('.wvPoint').first().getAttribute('data-description'),/09:00 · R.\s*45/)
   await p.locator('.wvCursor').press('Home')
   assert.match(await p.locator('.wvCursor').getAttribute('aria-valuetext'),/09:00/)
   await p.evaluate(()=>{metExpenses[0].amount=45;render()})
   assert.equal(await label('.metBalance h2'),'R$0')
   await p.evaluate(()=>{
    metExpenses.splice(0)
    for(const category of metCategories)metExpenses.push({category,amount:10,item:'Exemplo',day:0})
    render()
   })
   assert.equal(await label('.metBalance .metBad'),'-R$35')
   assert.equal(await p.locator('.metCosts li').count(),8)
   assert.match(await label('.metBalance ul'),/Prejuízo/)
   await p.evaluate(()=>{bookings.splice(0);render()})
   assert.equal(await label('.metBalance h2'),'-R$80')
   await p.evaluate(()=>{
    for(let i=0;i<8;i++){
      if(i)seed(-1,'09:00',i,0,'Concluído')
      seed(0,hour(540+i*60),i,0,'Concluído')
    }
    render()
   })
   assert.match(await label('.metVisitors'),/12,5%.*87,5%/)
   assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
   await p.evaluate(()=>{profile('Barbeiro');go(3)})
   assert.equal(await count(),0)
   assert.equal(await p.locator('.metVisit').count(),1)
   assert.deepEqual(errors,[])
   await p.close()
   console.log(width,'OK • caixa, margem, lucro, prejuízo, categorias, clientes, data brasileira, turno alterado, seleção pelo teclado e perfis')
  }
 }finally{await browser.close()}
})()
