// Prova independente no aplicativo, sem rede, sem modificar o banco.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const html = require('node:fs').readFileSync(__dirname+'/../../wv/index.html','utf8')
;(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    for (const n of [1,3]) {
      const page = await browser.newPage({offline:true, locale:'pt-BR',timezoneId:'America/Sao_Paulo',
        viewport:{width:n===1?390:1280,height:844}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.clock.setFixedTime(new Date('2026-06-30T19:00:00-03:00'))
      await page.setContent(html)
      const result = await page.evaluate(n=>{
        go(3)
        bookings.length=0
        metExpenses.length=0
        blocks.length=0
        let k=0,days=0
        for(let d=1;d<=30;d++){
          const day=d-30
          metExpenses.push({day,item:'Produtos',category:'Produtos',amount:d<=20?100*n:120*n})
          if(d%7===0)continue
          days++
          for(let j=0;j<12;j++){
            k++
            const status=k%26===0?'Cancelado':k%15===0?'Faltou':'Concluído'
            for(let i=1;i<=n;i++){
              bookings.push({day,id:i*1000+k,clientId:100*i+k%80,time:hour(540+j*50),min:40,prep:5,
                price:45,service:0,status,paid:status==='Concluído',receivedDay:day})
            }
          }
        }
        metPeriod='Mês'
        render()
        const text=s=>document.querySelector(s).textContent
        const amount=s=>Number(text(s).replace(/[^0-9,]/g,'').replace(',','.'))
        return {days,count:bookings.length,done:Number(text('.serviceTotals tfoot td')),
          income:amount('.metRevenue h2'),balance:amount('.metRevenue .metTotal b'),
          missing:[...document.querySelectorAll('details.report .metBad')].map(el=>Number(el.textContent))}
      }, n)
      assert.deepEqual(errors,[])
      console.log(n,result)
      assert.deepEqual(result,{days:26,count:312*n,done:280*n,income:12600*n,balance:9400*n,missing:[20*n,12*n]})
      await page.close()
    }
  } finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
