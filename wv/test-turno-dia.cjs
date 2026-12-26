const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  const page=await browser.newPage()
  await page.setContent(readFileSync('index.html','utf8'))
  const result=await page.evaluate(()=>{
   const base={start:540,end:1140,prep:5,step:10,lead:0,cancel:2}
   const week=Array(7).fill(null)
   week[dateAt(9).getDay()]={start:480,end:600}
   Object.assign(settings,localShift({...base,week}))
   const first=slots(9,0),off=slots(10,0)
   blocks.push({day:9,start:570,end:610})
   const open=availableMinutes(9),partial=availableMinutes(9,530,580),closed=availableMinutes(10)
   const invalid=[[],Array(7).fill(null),week.map(d=>d&&{start:600,end:500}),week.map(d=>d&&{start:'480',end:600})]
   const rejected=invalid.every(w=>{try{localShift({...base,week:w});return false}catch{return true}})
   Object.assign(settings,localShift(base))
   return {first,off,open,partial,closed,rejected,standard:availableMinutes(10)}
  })
  assert.deepEqual(result,{first:['08:00','08:10','08:20','08:30','08:40','08:50','09:00','09:10'],off:[],open:90,partial:40,closed:0,rejected:true,standard:600})
  console.log('Vagas, folga, capacidade, pausas, escala inválida e retorno ao turno padrão OK')
 }finally{await browser.close()}
})()
