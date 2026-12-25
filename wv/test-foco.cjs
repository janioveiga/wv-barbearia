const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const html=readFileSync(__dirname+'/index.html','utf8')

;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const width of [375,1366]){
   for(const theme of ['dark','light']){
    const p=await browser.newPage({viewport:{width,height:800},hasTouch:true,locale:'pt-BR',reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
    p.on('requestfailed',r=>errors.push(r.failure().errorText))
    await p.clock.setFixedTime(new Date('2026-12-24T17:00:00Z'))
    await p.setContent(html)
    await p.evaluate(()=>document.fonts.ready)
    if(theme==='light')await p.locator('.themeSwitch').tap()
    await p.locator('header nav button').nth(3).tap()
    await p.locator('.periods button').last().focus()
    // No Chromium 156 a data possui quatro posições, inclusive o acionador do calendário.
    for(let step=1;step<=4;step++){
     await p.keyboard.press('Tab')
     const ring=await p.evaluate(()=>{
      const label=document.querySelector('.metCalendar')
      const style=getComputedStyle(label)
      const rect=label.getBoundingClientRect()
      const visible=label.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
      return document.activeElement.id==='metDate'&&visible&&style.outlineStyle==='solid'&&
       parseFloat(style.outlineWidth)>=2&&style.outlineColor!=='rgba(0, 0, 0, 0)'
     })
     assert(ring,width+' '+theme+' · foco ausente em Escolher dia, Tab '+step)
    }
    const lines=await p.evaluate(()=>{
     for(const d of document.querySelectorAll('main details'))d.open=true
     const nodes=document.querySelectorAll('main .metTable td,main .report>summary,main .metGrid .between,main .metGrid summary,main .metGrid .metPizza li')
     const measures=[]
     for(const el of nodes){
      const s=getComputedStyle(el)
      for(const side of ['Top','Bottom']){
       if(s['border'+side+'Width']!=='0px')measures.push(s['border'+side]+' '+s['padding'+side])
      }
     }
     return [...new Set(measures)]
    })
    assert.equal(lines.length,1,'Divisórias diferentes em Métricas. '+lines.join(' / '))
    assert.match(lines[0],/^1px solid /)
    await p.evaluate(async()=>{await profile('Cliente');cliState.verified=true;cliTab('mine')})
    const gap=await p.evaluate(()=>document.querySelector('.cli-wrap>.primary').getBoundingClientRect().top-document.querySelector('.emptyPanel').getBoundingClientRect().bottom)
    assert(gap>=8,'Nova reserva está muito perto da mensagem de lista vazia')
    assert.deepEqual(errors,[])
    console.log(width,theme,'· 4 posições com foco · divisórias',lines[0],'· espaço antes de Nova reserva',gap,'px')
    await p.close()
   }
  }
 }finally{await browser.close()}
})()
