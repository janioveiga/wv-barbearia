const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {randomUUID}=require('node:crypto')
;(async()=>{
 assert(!readFileSync('index.html','utf8').includes('eqInviteCode'))
 const navegador=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
  for(const [width,dono,convites] of [[320,true,true],[1366,true,true],[390,false,true],[390,true,false]]){
   const pagina=await navegador.newPage({viewport:{width,height:760}})
   pagina.setDefaultTimeout(3500)
   const cliente=randomUUID(),code=randomUUID()
   const erros=[]
   pagina.on('pageerror',e=>erros.push(e.message))
   await pagina.route('http://localhost/**',rota=>rota.fulfill({contentType:'text/html',
    body:rota.request().url().endsWith('/painel')?readFileSync('painel.html','utf8'):`<meta charset="utf-8"><script>
    window.pedidos=[]
    onmessage=e=>{
     const porta=e.ports[0]
     const dados={servicos:{services:[]},estado:{open:true,expenses:[]},clientes:{clients:[
      {id:'${cliente}',name:'Ana',contact:'ana@example.org'},
      {id:'${randomUUID()}',name:'José',contact:'+5538999999999'}]},
      agenda:{bookings:[]},pausas:{blocks:[]},turno:{start:540,end:1140,step:10,prep:5,lead:0,cancel:2},
      convite:{code:'${code}',minutes:15}}
     porta.onmessage=({data})=>{
      const {id,recurso,acao,dados:args}=data
      if(recurso==='convite')pedidos.push({acao,args})
      porta.postMessage({id,status:200,resultado:dados[recurso]})
     }
     porta.postMessage({dono:${dono},convites:${convites},nome:'Lucas'})
    }
    </script><iframe width="${width}" height="740" sandbox="allow-scripts allow-modals allow-forms" src="/painel"></iframe>`}))
   await pagina.goto('http://localhost/')
   const f=pagina.frameLocator('iframe')
   await f.getByRole('button',{name:'Clientes',exact:true}).click()
   await f.locator('#eqList button').filter({hasText:'José'}).click()
   assert.equal(await f.locator('#eqInvite').count(),0)
   await f.getByRole('button',{name:'Fechar',exact:true}).click()
   await f.locator('#eqList button').filter({hasText:'Ana'}).click()
   assert.equal(await f.locator('#eqInvite').count(),Number(dono&&convites))
   if(dono&&convites){
    await f.locator('#eqInvite').click()
    assert.deepEqual(await pagina.evaluate(()=>pedidos),[])
    await f.locator('#eqConfirmInvite').click()
    const campo=f.locator('#eqInviteCode')
    assert.equal(await campo.inputValue(),code)
    assert.deepEqual(await pagina.evaluate(()=>pedidos),[{acao:'criar',args:{cliente}}])
    assert(await campo.evaluate(el=>el.closest('dialog').scrollWidth<=el.closest('dialog').clientWidth))
    await f.getByRole('button',{name:'Copiar código'}).click()
    await pagina.keyboard.press('Escape')
    await campo.waitFor({state:'detached'})
   }
   assert.deepEqual(erros,[])
   await pagina.close()
   console.log(width,'px · dono',dono,'· convites',convites,'OK')
  }
 }finally{await navegador.close()}
})()
