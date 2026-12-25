const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR',reducedMotion:'reduce'})
  page.setDefaultTimeout(2500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent(readFileSync('index.html','utf8'))
  await page.evaluate(()=>document.fonts.ready)
  const profile=role=>page.getByLabel('Perfil de demonstração').selectOption(role)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const check=async open=>{
   const label=page.locator('.shopStatus')
   assert.equal(await label.count(),1)
   assert.equal(await label.isVisible(),true)
   assert.equal((await label.textContent()).toLowerCase(),open?'barbearia aberta':'barbearia fechada')
   const [r,g,b]=await label.evaluate(el=>getComputedStyle(el,'::before').backgroundColor.match(/\d+/g).map(Number))
   assert(open ? g>r&&g>b : r>g&&r>b)
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  const booked=await page.evaluate(()=>JSON.stringify(bookings))
  for(const mode of ['dark','light']){
   if(mode==='light')await page.locator('.themeSwitch').click()
   for(const width of [390,320,346,360,376,941,1001,1111,1366]){
    await page.setViewportSize({width,height:844})
    await check(true)
    if(mode==='dark'&&width===390)await page.screenshot({path:'/tmp/wv-dono-aberta.png'})
    await profile('Cliente')
    await check(true)
    const slots=await page.evaluate(()=>cliAvailable())
    await profile('Dono')
    await click('Ajustes')
    await check(true)
    await click('Fechar loja')
    await check(false)
    await click('Hoje')
    await check(false)
    await profile('Cliente')
    await check(false)
    assert.deepEqual(await page.evaluate(()=>cliAvailable()),slots)
    if(mode==='light'&&width===390){
     await page.waitForFunction(()=>!document.querySelector('#notice').textContent,null,{timeout:5000})
     await page.screenshot({path:'/tmp/wv-cliente-fechada.png'})
    }
    await page.evaluate(()=>cfgToggle())
    await check(false)
    await profile('Dono')
    await click('Ajustes')
    await click('Abrir loja')
    await check(true)
    await click('Hoje')
   }
  }
  assert.equal(await page.evaluate(()=>JSON.stringify(bookings)),booked)
  assert.deepEqual(errors,[])
  console.log('Funcionamento verificado em 9 larguras, dois temas, dono e cliente. Reservas e horários preservados.')
 }finally{await browser.close()}
})()
