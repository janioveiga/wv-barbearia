const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('fs')
const html=fs.readFileSync(__dirname+'/index.html','utf8').replace('<script>','<script>window.WV_LOCAL=true;')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
 const p=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'})
 let fail=false
 await p.route('http://127.0.0.1:4177/**',route=>{
  const r=route.request(),url=new URL(r.url()).pathname,role=r.headers()['x-wv-perfil']
  if(url==='/')return route.fulfill({body:html,contentType:'text/html'})
  if(url==='/api/turno')return route.fulfill({json:{start:540,end:1140,step:10,prep:5,lead:0,cancel:2}})
  if(url==='/api/pausas')return route.fulfill({json:{blocks:[]}})
  if(url==='/api/estado')return route.fulfill({json:{open:true,expenses:[],goal:1000}})
  if(url==='/api/clientes')return route.fulfill({json:{clients:role==='Dono'?[{id:'one',name:'Exemplo dono',contact:'exemplo@example.com'}]:[]}})
  return route.fulfill({status:fail?503:200,json:role==='Cliente'?{slots:[]}:{bookings:[]}})
 })
 const results=[]
 async function check(name,fn){
  try{await p.goto('http://127.0.0.1:4177');await p.waitForSelector('.today');await fn();console.log('OK',name)}
  catch(e){console.log('FALHOU',name,e.message.slice(0,200));results.push(name)}
  fail=false
 }
 await check('Troca interrompida conserva somente os contatos do barbeiro',async()=>{
  await p.evaluate(()=>profile('Barbeiro')); fail=true
  await p.evaluate(async()=>{await profile('Dono');go(2)})
  assert.deepEqual(await p.evaluate(()=>[role,eqContacts.size]),['Barbeiro',0])
 })
 await check('Simulação do cliente não entra na agenda da equipe',async()=>{
  await p.evaluate(async()=>{await profile('Cliente');bookings.push({id:900,mine:true,status:'Agendado',time:'15:10',service:0,day:0});await profile('Dono')})
  assert.equal(await p.evaluate(()=>bookings.filter(b=>b.mine).length),0)
 })
 await check('Uma versão mais recente invalida o desfazer anterior',async()=>{
  await p.evaluate(()=>{
   const row={id:'A',version:'v2',name:'Exemplo',status:'concluido',date:metDateValue(0),time:'14:00',service:0,price:45,paid:true}
   applyAgenda({bookings:[row]},'Dono')
   historyActions=[{...bookings[0],status:'Agendado',undoVersion:'v1'}]
   detail(bookings[0].id)
  })
  assert.equal(await p.getByText('Desfazer última alteração').count(),0)
 })
 await check('Atendimento de amanhã permite remarcar, sem baixa antecipada',async()=>{
  await p.evaluate(()=>{seed(1,'10:00',0,0);detail(bookings[0].id)})
  assert.equal(await p.getByText('Remarcar',{exact:true}).count(),1)
  assert.equal(await p.getByText(/Concluir atendimento|Iniciar atendimento|Registrar falta/).count(),0)
 })
 await check('O campo de data tem foco visível pelo teclado',async()=>{
  await p.evaluate(()=>{go(3);document.querySelector('.periods button:last-child').focus()})
  await p.keyboard.press('Tab')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'metDate')
  assert.equal(await p.locator('.metCalendar').evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth)>=2),true)
 })
 await check('Painel sem reserva mantém distância do botão',async()=>{
  const gap=await p.evaluate(async()=>{await profile('Cliente');cliState.verified=true;cliTab('mine');const el=document.querySelector('.emptyPanel');return el.nextElementSibling.getBoundingClientRect().top-el.getBoundingClientRect().bottom})
  assert(gap>=10)
 })
 await check('Linhas dos detalhes respeitam a grade',async()=>{
  await p.evaluate(()=>{go(3);document.querySelector('.wvValues').open=true})
  assert(await p.locator('.wvValues .between').first().evaluate(e=>getComputedStyle(e).paddingTop===getComputedStyle(e).getPropertyValue('--row').trim()))
 })
 await check('Cliente recebe alternativa sem confirmar e respeita os 60 dias da agenda local',async()=>{
  await p.evaluate(async()=>{await profile('Cliente');blocks.push({day:0,start:540,end:1140});render()})
  assert.match(await p.locator('.firstSlot').innerText(),/amanhã/i)
  await p.locator('.firstSlot').click()
  assert.deepEqual(await p.evaluate(()=>[cliState.day,bookings.length,document.activeElement.matches('.cli-review .primary')]),[1,0,true])
  await p.evaluate(()=>{blocks.push({day:60,start:540,end:1140});cliPick('day',60)})
  assert.equal(await p.locator('.firstSlot').count(),0)
  assert(await p.getByRole('button',{name:'Próximos dias'}).isDisabled())
  assert.equal(await p.locator('.cli-days button:enabled').count(),1)
  await p.evaluate(async()=>{await profile('Dono');go(1);pickDay(61)})
  assert(await p.locator('.newSlot').isDisabled())
 })
 if(results.length)process.exitCode=1
 }finally{await browser.close()}
})()
