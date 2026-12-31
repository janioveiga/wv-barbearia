import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {piloto} from './piloto.mjs'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=piloto({WV_VINCULO_WHATSAPP:"sim",WV_PREFERENCIAS_WHATSAPP:"sim",SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0)
await once(server,'listening')
const base='http://localhost:'+server.address().port
const db='wv-integracao-'+randomUUID()
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:['pipe','pipe','pipe']})
const sql=q=>docker(['exec','-i',db,'psql','-XqAt','-U','postgres','-v','ON_ERROR_STOP=1'],q).trim()
try{
 const ready=await fetch(base+'/painel')
 assert.equal(ready.status,200,'Rota do painel principal')
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 for(let n=0;n<100;n++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}
  catch{await new Promise(r=>setTimeout(r,300))}
 }
 const dono=randomUUID(),barbeiro=randomUUID(),loja=randomUUID()
 sql('create role service_role;create role anon;create role authenticated;'+execFileSync('cat',['../../fase4/perfis-teste.sql'],{cwd:import.meta.dirname})+execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname})+`
 insert into auth.users(id,email_confirmed_at) values ('${dono}',now()),('${barbeiro}',now());
 insert into lojas(id,nome) values ('${loja}','WV teste');
 insert into profissionais(loja_id,usuario_id,nome,dono) values ('${loja}','${dono}','João',true),('${loja}','${barbeiro}','Barbeiro',false);`)
 for(const file of ['profissionais.sql','historico-feedback.sql','feedback.sql','../whatsapp/banco.sql','../whatsapp/vinculo.sql','autoatendimento.sql','../whatsapp/avisos.sql'])sql(readFileSync(import.meta.dirname+'/'+file,'utf8'))
 sql(`insert into public.clientes(loja_id,nome,email) values ('${loja}','Maria','m@example.org');`)
 const abrir=async(width,uid=dono)=>{

  const p=await browser.newPage({viewport:{width,height:850}})
  const errors=[]
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  await p.route(url+'/**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   if(req.method()==='OPTIONS')return r.fulfill({headers})
   const reply=json=>r.fulfill({headers,json})
   if(path==='/auth/v1/token')return reply({access_token:'inicial',user:{factors:[{id:'f',factor_type:'totp',status:'verified'}]}})
   if(path==='/auth/v1/factors/f/challenge')return reply({id:'desafio'})
   if(path==='/auth/v1/factors/f/verify')return reply({access_token:'simulado'})
   assert.equal(req.headers().authorization,'Bearer simulado')
   if(path==='/auth/v1/logout')return reply({})
   const rpc=path.split('/').at(-1)
   assert(/^wv_[a-z_]+$/.test(rpc))
   const args=Object.entries(req.postDataJSON()).map(([k,v])=>{
    assert(['p_acao','p_dados','acao','dados','unidade','profissional'].includes(k))
    return k+" => '"+(typeof v==='object'?JSON.stringify(v):v).replaceAll("'","''")+"'"
   })
   try{
    const result=sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claims='{"aal":"aal2"}';select public.${rpc}(${args.join(',')});commit;`)
    return reply(JSON.parse(result))
   }catch(e){
    if(e.stderr?.includes('Orientações alteradas'))return r.fulfill({headers,status:400,json:{code:'40001'}})
    console.error(rpc,e.stderr?.slice(0,250))
    return r.fulfill({headers,status:400,json:{code:'23514'}})
   }
  })
  await p.goto(base)
  await p.fill('#login [name=email]','exemplo@example.org')
  await p.fill('#login [name=password]','simulado')
  await p.click('#login button')
  await p.fill('#mfa-codigo','234567')
  await p.click('#mfa button')
  const f=p.frameLocator('#painel')
  const click=name=>f.getByRole('button',{name,exact:true}).click()
  await f.getByRole('button',{name:'Hoje',exact:true}).waitFor()
  if(uid===barbeiro){
   assert.equal(await f.getByRole('button',{name:'Feedback'}).count(),0)
   await click('Ajustes')
   assert.equal(await f.locator('#cfgOrcamento').count(),0)
   await click('Vincular número')
   await f.locator('#cfgVinculo input').fill('38999990123')
   await click('Gerar código')
   const comando=await f.locator('#cfgVinculo strong').innerText()
   assert.match(comando,/^Vincular [0-9]{8}$/)
   assert.equal(sql(`begin;set local role service_role;select public.wv_confirmar_whatsapp('5538999990123','${comando.slice(-8)}');commit;`),'t')
   await click('Verificar vínculo')
   await f.locator('#cfgVinculo').getByText(/final 0123/).waitFor()
   const avisos=f.locator('#cfgAvisos')
   await avisos.locator('[name=summary]').check()
   await avisos.locator('[name=morning]').fill('07:30')
   await avisos.locator('[name=alerts]').check()
   await avisos.locator('[name=reminder]').check()
   await avisos.locator('[name=minutes]').fill('19')
   await click('Salvar preferências')
   await avisos.getByText('Preferências salvas.').waitFor()
   assert.deepEqual(JSON.parse(sql('select opcoes from wv_interno.preferencias_avisos')),{summary:true,alerts:true,reminder:true,minutes:19,morning:450})
   await click('Hoje')
   await click('Ajustes')
   await f.locator('#cfgAvisos [name=minutes]').waitFor()
   assert.equal(await avisos.locator('[name=minutes]').inputValue(),'19')
   assert.equal(await avisos.locator('[name=morning]').inputValue(),'07:30')
   await click('Desvincular')
   await click('Confirmar desvínculo')
   await f.getByRole('button',{name:'Vincular número'}).waitFor()
   assert.equal(sql('select count(*) from wv_interno.numeros_equipe'),'0')
   assert.equal(sql('select count(*) from wv_interno.preferencias_avisos'),'0')
   assert.deepEqual(errors,[])
   await p.close()
   return
  }
  await click('Feedback')
  await f.locator('#fbTexto').waitFor()
  const aplicar=async texto=>{
   await f.locator('#fbTexto').fill(JSON.stringify({versao:1,feedbacks:[texto]}))
   await click('Revisar resposta')
   await click('Aplicar feedback')
  }
  return {f,p,click,aplicar,errors}
 }
 const a=await abrir(390),b=await abrir(1366)
 await a.aplicar('Primeira orientação')
 await a.f.locator('#fbAtual').getByText('Primeira orientação').waitFor()
 await b.aplicar('Rascunho')
 await b.f.locator('#fbErro').getByText(/outro aparelho/).waitFor()
 assert.match(await b.f.locator('#fbTexto').inputValue(),/Rascunho/)
 assert.equal(sql('select revisao from wv_interno.feedback'),'1')
 await b.click('Conferir alterações')
 await b.f.locator('#fbAtual').getByText('Primeira orientação').waitFor()
 assert.match(await b.f.locator('#fbTexto').inputValue(),/Rascunho/)
 await b.click('Hoje')
 await b.click('Feedback')
 await b.f.locator('#fbAtual').getByText('Primeira orientação').waitFor()
 for(const individual of [false,true]){
  if(individual){
   await b.f.locator('#fbEscopo').selectOption('0')
   await b.f.locator('#fbPessoal').check()
  }
  const download=b.p.waitForEvent('download')
  await b.f.locator('#fbExportar').click()
  const arquivo=JSON.parse(readFileSync(await (await download).path()))
  assert.equal(arquivo.clientes.length,1)
  assert.equal(arquivo.clientes[0].email,individual?'m@example.org':undefined)
  assert.equal('despesas' in arquivo,!individual)
 }
 await b.f.locator('#fbRestaurar').click()
 await b.f.locator('#fbConfirmar').click()
 await b.f.locator('#fbAtual').getByText('Fixas').waitFor()
 assert.equal(sql('select count(*) from wv_interno.eventos_feedback'),'4')
 assert.deepEqual([...a.errors,...b.errors],[])
 await a.click('Ajustes')
 const limite=a.f.locator('#cfgOrcamento')
 await limite.locator('[name=tetoCentavos]').fill('12,50')
 await limite.locator('[name=tarifaCentavos]').fill('0,25')
 await a.click('Salvar limite')
 await limite.getByText('Limite salvo.').waitFor()
 assert.match(await limite.innerText(),/bloqueados/i)
 assert.equal(sql('select teto_centavos,tarifa_centavos,mensal from wv_interno.limites_avisos'),'1250|25|0')
 await b.click('Ajustes')
 const outro=b.f.locator('#cfgOrcamento')
 await outro.locator('[name=tetoCentavos]').waitFor()
 assert.equal(await outro.locator('[name=tetoCentavos]').inputValue(),'12,50')
 assert.equal(await outro.locator('[name=tarifaCentavos]').inputValue(),'0,25')
 assert.deepEqual([...a.errors,...b.errors],[])
 await abrir(320,barbeiro)
 console.log('OK · limite do dono entre aparelhos, preferências persistidas, revogação e orçamento oculto do barbeiro')
 console.log('OK · painel, PostgreSQL, autenticação simulada, 2 aparelhos, conflito, exportações, restauração, auditoria e barbeiro')
}finally{
 try{docker(['rm','-fv',db])}catch{}
 await browser.close()
 server.close()
}
