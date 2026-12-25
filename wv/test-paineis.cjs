const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const html=readFileSync(__dirname+'/index.html','utf8')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 const findings=new Map()
 let views=0,focusChecks=0
 const report=(key,context)=>{
   const item=findings.get(key)||{total:0,first:context}
   item.total++
   findings.set(key,item)
 }
 try{
  for(const width of [320,390,768,820,1024,1366]){
   const p=await browser.newPage({viewport:{width,height:844},locale:'pt-BR',hasTouch:true,reducedMotion:'reduce'})
   await p.clock.setFixedTime(new Date('2026-12-24T17:00:00Z'))
   p.setDefaultTimeout(4000)
   p.on('pageerror',err=>report(err.message,width))
   for(const theme of ['dark','light']){
    await p.goto('about:blank')
    await p.setContent(html)
    await p.evaluate(()=>document.fonts.ready)
    if(theme==='light')await p.locator('.themeSwitch').tap()
    assert.equal(await p.locator('html').getAttribute('data-theme'),theme)
    await p.evaluate(()=>document.activeElement.blur())
    await p.keyboard.press('Tab')
    const ring=await p.evaluate(()=>{
     const el=document.activeElement
     const style=getComputedStyle(el)
     return el.matches(':focus-visible')&&parseFloat(style.outlineWidth)>=2&&style.outlineStyle!=='none'&&style.outlineColor!=='rgba(0, 0, 0, 0)'
    })
    if(!ring)report('Foco ausente no Tab',width+' '+theme)
    focusChecks++
    const results=await p.evaluate(async()=>{
     const checks=[]
     const surface=new Set()
     let context=''
     const check=(name,expected)=>{
      const trouble=[]
      const root=document.documentElement
      const main=document.querySelector('main')
      if(!main?.innerText.trim())trouble.push('Conteúdo vazio')
      if(expected&&!expected.test(main.innerText))trouble.push('Ausência da indicação '+expected)
      if(root.scrollWidth>innerWidth)trouble.push('Excesso na página '+(root.scrollWidth-innerWidth)+' px')
      const elements=document.querySelectorAll('main button,main summary,main select,main input,main section,main article,main details,main table,main .panel,header button,header select')
      const panelStyles=[...main.querySelectorAll('.cfgGrid section,.metGrid>section,.metGrid>.metVisit,.report,.cli-grid>section,.emptyPanel,.cli-booking,.nextVisit,.clientDirectory,.schedule:not(:empty)')].map(el=>getComputedStyle(el))
      for(const style of panelStyles){
       surface.add([style.backgroundColor,style.borderTopLeftRadius,style.borderTopColor,style.borderTopWidth].join(' '))
       if(style.backgroundColor==='rgba(0, 0, 0, 0)'||style.backgroundColor===getComputedStyle(document.body).backgroundColor||!parseFloat(style.borderTopLeftRadius))
         trouble.push('Fundo ou cantos ausentes no painel')
      }
      if(surface.size>1)trouble.push('Painéis de aparência diferente')
      let tap=false
      for(const el of elements){
       const r=el.getBoundingClientRect()
       if(!r.width||!r.height)continue
       const style=getComputedStyle(el)
       const hint=el.localName+'.'+el.className
       if(r.left< -1||r.right>innerWidth+1)trouble.push('Fora da tela '+hint)
       if(el.matches('button,input,summary,select')&&style.webkitTapHighlightColor!=='rgba(0, 0, 0, 0)')tap=true
       if(el.matches('section,article,details,.panel')&&el.clientWidth+2<el.scrollWidth)trouble.push('Conteúdo excede '+hint+' '+(el.scrollWidth-el.clientWidth)+'px')
      }
      if(tap)trouble.push('Destaque de toque não removido')
      checks.push([context+' '+name,[...new Set(trouble)]])
     }
     for(const empty of [false,true]){
      if(empty){
       bookings.length=0
       blocks.length=0
       metExpenses.length=0
       people.length=0
       eqContacts.clear()
      }
      for(const r of ['Dono','Barbeiro']){
       context=r+(empty?' sem registros':' com registros')
       await profile(r)
       for(const [i,name] of ['Hoje','Agenda','Clientes','Métricas','Ajustes'].entries()){
        go(i)
        if(i===3){
         for(const period of ['Hoje','Semana','Mês','Dia']){
          metPeriod=period
          metDay=-3
          render()
          document.querySelectorAll('main details').forEach(d=>d.open=false)
          check(name+' '+period,empty?/Nenhum valor|Nenhuma despesa|Nenhum cliente/i:null)
          document.querySelectorAll('main details').forEach(d=>d.open=true)
          check(name+' '+period+' expandido',empty?/Nenhum serviço concluído/i:null)
         }
        }else{
         check(name,empty?[ /Sem atendimentos|Agenda em dia/i,/Nenhum agendamento/i,/Nenhum cliente/i,null,null ][i]:null)
         if(i===0&&!empty){
          document.querySelectorAll('main details').forEach(d=>d.open=true)
          check(name+' expandido')
         }
        }
       }
      }
      context='Cliente'+(empty?' sem registros':' com registros')
      await profile('Cliente')
      cliState.verified=true
      cliState.day=0
      if(empty)blocks.push({day:0,start:0,end:1440})
      else{
       seed(1,'15:00',24,0)
       bookings.at(-1).mine=true
      }
      cliTab('new')
      check('Agendar',empty?/Sem horários/i:/Primeira vaga/i)
      if(!empty){
       cliPick('time',cliAvailable()[0])
       check('Revisar reserva',/Revisar reserva/i)
      }
      cliTab('mine')
      check('Minhas reservas',empty?/não tem reservas/i:/Remarcar/i)
      if(empty){
       services.length=0
       cliTab('new')
       check('Agendar sem serviços',/Nenhum serviço|Sem serviços/i)
       for(const r of ['Dono','Barbeiro']){
        context=r+' sem serviços'
        await profile(r)
        go(4)
        check('Ajustes',/Nenhum serviço cadastrado/i)
       }
      }
     }
     return checks
    })
    for(const [name,issues] of results){
     views++
     for(const issue of issues)report(issue,[width,theme,name].join(' '))
    }
   }
   await p.close()
  }
 }finally{await browser.close()}
 console.log(views,'verificações de telas e estados,',focusChecks,'verificações de foco pelo teclado.')
 for(const [issue,{total,first}] of findings)console.error(total,issue,'·',first)
 assert.equal(findings.size,0)
})()
