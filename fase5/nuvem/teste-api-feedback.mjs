import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {iniciar} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const env={SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste',WV_MFA:'sim'}
const piloto={equipe:true,feedback:true}
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 for(const [opcoes,mfa,ativo] of [[{},'sim',false],[{feedback:true},'sim',false],[piloto,'nao',false],[{...piloto,somenteEquipe:true},'sim',false],[piloto,'sim',true]]){
  const server=iniciar({...env,WV_MFA:mfa},0,opcoes)
  try{
   await once(server,'listening')
   const base='http://127.0.0.1:'+server.address().port
   const config=await (await fetch(base+'/config')).json()
   assert.equal(config.feedback,ativo)
   const csp=(await fetch(base+'/painel')).headers.get('content-security-policy')
   assert.equal(csp.includes('allow-downloads'),ativo)
   if(!ativo)continue
   for(const dono of [false,true]){
    const p=await browser.newPage()
    p.setDefaultTimeout(3500)
    const chamadas=[],agenda=[]
    const cursor='10000000-0000-4000-8000-000000000005'
    await p.route(url+'/**',r=>{
     const req=r.request(),path=new URL(req.url()).pathname
     const reply=(json,status=200)=>r.fulfill({json,status,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}})
     if(req.method()==='OPTIONS')return reply({})
     if(path==='/auth/v1/token')return reply({access_token:'inicial',user:{factors:[{id:'f',factor_type:'totp',status:'verified'}]}})
     if(path==='/auth/v1/factors/f/challenge')return reply({id:'desafio'})
     if(path==='/auth/v1/factors/f/verify')return reply({access_token:'segunda'})
     assert.equal(req.headers().authorization,'Bearer segunda')
     if(path.endsWith('/wv_meu_perfil'))return reply({dono,unidade:'loja',profissional:'p',nome:'Teste'})
     if(path.endsWith('/wv_agenda')){
      const {acao,dados}=req.postDataJSON()
      agenda.push(acao)
      return reply(dados.after?{bookings:[]}:{bookings:[],next:cursor,...(dono?{lote:500}:{})})
     }
     assert.equal(path,'/rest/v1/rpc/wv_feedback')
     const body=req.postDataJSON()
     chamadas.push(body)
     if(body.p_acao==='exportar')return reply({historico:{reservas:Array.from({length:1001},(_,id)=>({id}))}})
     if(body.p_dados.revisao===9)return reply({code:'40001'},400)
     return reply({revisao:0,feedbacks:null})
    })
    // Substitui somente o conteúdo do iframe para exercitar a porta real com mensagens arbitrárias.
    await p.route(base+'/painel',r=>r.fulfill({contentType:'text/html',body:`<script>
     const c=new MessageChannel()
     c.port1.onmessage=e=>window.inicio=e.data
     window.enviar=msg=>new Promise(resolve=>{
      c.port1.onmessage=e=>{window.ultimo=e.data.resultado;resolve(e.data.status)}
      c.port1.postMessage(msg)
     })
     parent.postMessage(location.hash,'*',[c.port2])
    </script>`}))
    await p.goto(base)
    await p.fill('#login [name=email]','teste@example.org')
    await p.fill('#login [name=password]','simulado')
    await p.click('#login button')
    await p.fill('#mfa-codigo','234567')
    await p.click('#mfa button')
    const iframe=await p.waitForSelector('#painel')
    assert.equal((await iframe.getAttribute('sandbox')).includes('allow-downloads'),dono)
    const frame=await iframe.contentFrame()
    await frame.waitForFunction(()=>window.inicio)
    assert.equal(await frame.evaluate(()=>window.inicio.feedback),dono)
    // Simula servidores com e sem a opção de continuação em lotes maiores.
    for(const dados of [{},{after:cursor},{after:cursor}]){
     assert.equal(await frame.evaluate(msg=>window.enviar(msg),{id:1,recurso:'agenda',acao:'ler',dados}),200)
    }
    assert.deepEqual(agenda,['ler',dono?'ler_lote':'ler','ler'])
    const enviar=(acao,dados)=>frame.evaluate(msg=>window.enviar(msg),{id:1,recurso:'feedback',acao,dados})
    for(const [acao,dados] of [['ler',{}],['salvar',{revisao:0,feedbacks:['Agendar']}],['restaurar',{revisao:1}],['exportar',{individual:false,identificado:false}],['exportar',{individual:true,identificado:false,cliente:'00000000-0000-0000-0000-000000000001'}]]){
     assert.equal(await enviar(acao,dados),dono?200:403)
     if(dono&&acao==='exportar')assert.equal(await frame.evaluate(()=>window.ultimo.historico.reservas.at(-1).id),1000)
     if(dono)assert.deepEqual(chamadas.pop(),{p_acao:acao,p_dados:dados})
    }
    if(dono){
     for(const [acao,dados] of [['ler',{id:1}],['salvar',{revisao:0,feedbacks:[]}],['salvar',{revisao:1,feedbacks:[' ']}],['salvar',{revisao:1,feedbacks:['a'.repeat(601)]}],['salvar',{revisao:1,feedbacks:Array(11).fill('a')}],['restaurar',{revisao:-1}],['exportar',{individual:false,identificado:1}],['exportar',{individual:true,identificado:false}],['exportar',{individual:false,identificado:true,cliente:'x'}]]){
      assert.equal(await enviar(acao,dados),422)
     }
     assert.equal(await enviar('restaurar',{revisao:9}),409)
     chamadas.pop()
    }
    assert.equal(chamadas.length,0)
    await p.close()
   }
  }finally{server.close()}
 }
 console.log('Feedback · piloto opcional, MFA simulado, permissões, quatro ações, validação e conflito OK')
}finally{await browser.close()}
