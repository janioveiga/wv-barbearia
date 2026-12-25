const {chromium}=require('playwright')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR',reducedMotion:'reduce'})
 await page.clock.setFixedTime(new Date('2026-12-24T17:00:00Z'))
 await page.setContent(require('fs').readFileSync('index.html','utf8'))
 await page.evaluate(()=>{
   metExpenses.push(...['Água e energia','Internet','Manutenção'].map((category,i)=>({category,amount:[290,99,185][i],day:0,item:category})))
   go(3)
   return document.fonts.ready
 })
 await page.screenshot({path:'/tmp/visao.png'})
 for(const [selector,name] of [['.metBalance','lucro'],['.metCosts','despesa']]){
   await page.locator('.themeSwitch').click()
   await page.evaluate(selector=>{
     const el=document.querySelector(selector)
     scrollTo(0,el.getBoundingClientRect().top+scrollY-6)
   },selector)
   await page.screenshot({path:'/tmp/'+name+'.png'})
 }
 }finally{await browser.close()}
})()
