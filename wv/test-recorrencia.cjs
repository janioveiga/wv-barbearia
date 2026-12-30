const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/index.html','utf8')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [320,390,1366]){
   const p=await b.newPage({viewport:{width,height:840},locale:'pt-BR'})
   await p.setContent(html)
   await p.evaluate(()=>{
    const rows=[]
    function add(client,day,priorVisit=false,status='concluido'){
     rows.push({client,id:String(rows.length),date:metDateValue(day),time:'10:00',service:0,price:45,min:30,prep:0,status,priorVisit})
    }
    add(0,0,true);add(1,0);add(1,0);add(2,-5);add(2,0)
    add(3,-45,true);add(3,-42,true)
    add(4,-50);add(4,-20)
    add(5,-50);add(5,-19)
    add(6,-45);add(6,-45);add(6,-39,false,'falta')
    applyAgenda({bookings:rows},'Dono')
    metPeriod='Hoje';go(3)
   })
   const values=await p.locator('.metVisitors .between b').allTextContents()
   assert.deepEqual(values.map(v=>parseInt(v)),[1,2])
   assert.match(await p.locator('.metPeople details p').textContent(),/1 de 3 clientes/)
   await p.evaluate(()=>{bookings.length=0;render()})
   assert.match(await p.locator('.metPeople').textContent(),/Nenhum cliente atendido/)
   console.log(width,'OK | cliente antigo, visitas repetidas, retorno em 30 e 31 dias, falta e histórico vazio')
   await p.close()
  }
 }finally{await b.close()}
})()
