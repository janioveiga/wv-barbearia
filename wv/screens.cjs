const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  const html=readFileSync('index.html','utf8')
  let count=0
  for(let width of [1366,390,320,360,430,768,820,960]){
   const page=await browser.newPage({viewport:{width,height:width===390?844:900},locale:'pt-BR',reducedMotion:'reduce'})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.setContent(html)
   await page.evaluate(()=>document.fonts.ready)
   for(const mode of ['dark','light']){
    if(mode==='light') await page.locator('.themeSwitch').click()
    assert.equal(await page.locator('html').getAttribute('data-theme'),mode)
    await page.evaluate(()=>profile('Dono'))
    for(let i=0;i<=5;i++){
     await page.evaluate(i=>i===5?profile('Cliente'):go(i),i)
     const extra=await page.evaluate(()=>document.body.scrollWidth-innerWidth)
     assert(extra<=0,mode+' / '+width+' / '+i+' excede '+extra)
     if(i<2){
      const contraste=await page.locator('.newSlot').first().evaluate(el=>{
       const css=getComputedStyle(el)
       const luz=cor=>cor.match(/\d+/g).slice(0,3).reduce((s,v,k)=>{
        const c=v/255
        return s+[.2126,.7152,.0722][k]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
       },0)
       const a=luz(css.color), b=luz(css.backgroundColor)
       return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
      })
      assert(contraste>=4.5,'Novo horário com contraste insuficiente em '+mode+' / '+width)
     }
     count++
     if([1366,390].includes(width))await page.screenshot({path:'/tmp/wv-'+mode+'-'+width+'-'+i+'.png',fullPage:width!==390})
    }
   }
   assert.deepEqual(errors,[])
   await page.close()
  }
  console.log(count,'combinações de tela, tema e largura sem excesso lateral')
 }finally{await browser.close()}
})()
