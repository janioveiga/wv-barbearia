const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  const page=await b.newPage()
  await page.setContent(require('fs').readFileSync('index.html','utf8'))
  const result=await page.evaluate(()=>{
   const week=Array(7).fill(null)
   week[dateAt(-2).getDay()]={start:600,end:780}
   const history=[{date:metDateValue(-7),start:540,end:960},{date:metDateValue(-3),start:540,end:960,week}]
   setShiftHistory(history)
   blocks.push({day:-2,start:600,end:630})
   const first=[-8,-7,-4,-3,-2,-1,0].map(d=>availableMinutes(d))
   settings.start=480
   const after=[-7,-2,0].map(d=>availableMinutes(d))
   const bad=[...history,history[0]]
   let rejected=false
   try{setShiftHistory(bad)}catch{rejected=true}
   return {first,after,rejected}
  })
  assert.deepEqual(result,{first:[600,420,420,0,150,0,600],after:[420,150,660],rejected:true})
  console.log('Histórico de escala, folga, pausa, data de vigência, ausência de versão e ordem inválida OK')
 }finally{await b.close()}
})()
