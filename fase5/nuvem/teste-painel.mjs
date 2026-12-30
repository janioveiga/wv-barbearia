import assert from 'node:assert/strict'
import {iniciar} from './servidor.mjs'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co'
const server=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,{cadastro:true,acesso:true})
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
 sql('create role anon;create role authenticated;'+execFileSync('cat',['../../fase4/perfis-teste.sql'],{cwd:import.meta.dirname})+execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname})+`
 insert into auth.users(id,email_confirmed_at) values ('${dono}',now()),('${barbeiro}',now());
 insert into lojas(id,nome) values ('${loja}','WV teste');
 insert into profissionais(loja_id,usuario_id,nome,dono) values ('${loja}','${dono}','João',true),('${loja}','${barbeiro}','Barbeiro',false);`)
 for(const a of ['autoatendimento.sql','vinculo.sql','primeiro-cliente.sql','profissionais.sql','contatos.sql'])sql(execFileSync('cat',[a],{cwd:import.meta.dirname,encoding:'utf8'}))
 for(const [width,uid] of [[390,dono],[1366,dono],[320,barbeiro]]){
  const p=await browser.newPage({viewport:{width,height:850}})
  const errors=[]
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  await p.route(url+'/**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   if(req.method()==='OPTIONS')return r.fulfill({headers})
   const reply=json=>r.fulfill({headers,json})
   if(path==='/auth/v1/token')return reply({access_token:'simulado'})
   assert.equal(req.headers().authorization,'Bearer simulado')
   if(path==='/auth/v1/logout')return reply({})
   const rpc=path.split('/').at(-1)
   assert(/^wv_[a-z_]+$/.test(rpc))
   const args=Object.entries(req.postDataJSON()).map(([k,v])=>{
    assert(['acao','dados','unidade','profissional'].includes(k))
    return k+" => '"+(typeof v==='object'?JSON.stringify(v):v).replaceAll("'","''")+"'"
   })
   try{
    const result=sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';select public.${rpc}(${args.join(',')});commit;`)
    return reply(JSON.parse(result))
   }catch(e){
    console.error(rpc,e.stderr?.slice(0,250))
    return r.fulfill({headers,status:400,json:{code:'23514'}})
   }
  })
  await p.goto(base)
  if(width===390)await p.screenshot({path:'/tmp/wv-login.png'})
  await p.fill('[name=email]','exemplo@example.org')
  await p.fill('[name=password]','simulado')
  await p.click('#login button')
  const f=p.frameLocator('#painel')
  const click=name=>f.getByRole('button',{name,exact:true}).click()
  await click('Ajustes')
  assert.equal(await f.locator('.profile select').count(),0)
  assert.equal(await f.getByText('Lucas',{exact:true}).count(),0)
  if(width===390){
   await click('Novo serviço')
   await f.locator('[name=serviceName]').fill('Corte teste')
   await f.locator('[name=price]').fill('42,50')
   await click('Salvar serviço')
   await f.getByText('Corte teste',{exact:true}).waitFor().catch(async e=>{console.error((await f.locator('body').innerText()).slice(-540));throw e})
   await click('Clientes')
   await click('Novo cliente')
   await f.locator('#eqName').fill("João D'Ávila")
   await f.locator('#eqContact').fill('cliente@example.org')
   await f.locator('#sheet form button.primary').click()
   await f.locator('#sheet').waitFor({state:'hidden'})
   await f.locator('#eqList button').first().click()
   await click('Corrigir cadastro')
   await f.locator('#eqContact').fill('corrigido@example.org')
   await click('Salvar cadastro')
   await f.locator('#sheet').waitFor({state:'hidden'})
   assert.equal(sql('select email from clientes'),'corrigido@example.org')
   console.log('OK | Correção de ficha sem conta pela equipe')
   await click('Agenda')
   await click('Novo horário')
   await f.locator('#eqName').fill("João D'Ávila")
   await f.locator('#eqDay').selectOption('1')
   await f.locator('#eqSubmit').click()
   await f.locator('.booking').waitFor()
   assert.equal(sql('select preco from reservas'),'4250')
   await click('Métricas')
   await f.locator('[onclick="metExpense()"]').first().click()
   await f.locator('[name=item]').fill('Lâminas de teste')
   await f.locator('[name=amount]').fill('12,85')
   await f.locator('#sheet button.primary').click()
   await f.locator('#sheet').waitFor({state:'hidden'})
   assert.equal(sql('select valor from despesas'),'1285')
   // Só no banco descartável. Atendimento anterior ao turno atual.
   sql(`begin;set local timezone='America/Sao_Paulo';
   alter table public.reservas disable trigger reservar;
   insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo)
    select loja_id,profissional_id,cliente_id,servico_id,current_date,preco,duracao,preparo,
     tstzrange(current_date::timestamptz,current_date::timestamptz+interval '35 minutes') from public.reservas;
   alter table public.reservas enable trigger reservar;commit;`)
   await click('Atualizar dados')
   await f.locator('.today').waitFor()
   await click('Concluir')
   await click('Recebi tudo')
   await f.locator('#sheet').waitFor({state:'hidden'})
   assert.equal(sql('select count(*) from recebimentos'),'1')
   await click('Métricas')
   assert.match(await f.locator('.metRevenue h2').innerText(),/42,50/)
   assert.match(await f.locator('.metRevenue .metTotal b').innerText(),/29,65/)
   await p.screenshot({path:'/tmp/wv-caixa.png'})
   await f.locator('nav').getByRole('button',{name:'Hoje'}).click()
   await f.locator('.schedule summary').click()
   await f.locator('.booking').first().click()
   await click('Desfazer última alteração')
   await f.locator('#sheet').waitFor({state:'hidden'})
   assert.equal(sql('select count(*) from recebimentos'),'0')
   await click('Detalhes')
   await click('Registrar falta')
   await click('Confirmar')
   await f.locator('#sheet').waitFor({state:'hidden'})
   assert.equal(sql("select count(*) from reservas where status='falta'"),'1')
   await click('Métricas')
   assert.doesNotMatch(await f.locator('.metRevenue h2').innerText(),/42,50/)
   await click('Agenda')
   await p.screenshot({path:'/tmp/wv-nuvem-agenda.png'})
   console.log('Atendimento, recebimento de R$ 42,50, saldo R$ 29,65, desfazer e falta OK')
   await click('Clientes')
   assert.equal(await f.locator('#eqList button').count(),1)
   console.log('390 px · serviço, cliente, reserva, despesa e recarga no PostgreSQL')
  }else{
   await f.getByText('Corte teste',{exact:true}).waitFor().catch(async e=>{console.error((await f.locator('body').innerText()).slice(-540));throw e})
   if(uid===barbeiro)assert.equal(await f.getByText('Novo serviço').count(),0)
   await click('Clientes')
   assert.equal(await f.locator('#eqList button').filter({hasText:"João D'Ávila"}).count(),uid===dono?1:0)
  }
  for(const t of ['Hoje','Agenda','Clientes','Métricas','Ajustes']){
   await click(t)
   assert(await f.locator('body').evaluate(b=>b.scrollWidth<=b.ownerDocument.documentElement.clientWidth),t)
  }
  await p.context().setOffline(true)
  await f.locator('#aviso-rede').waitFor()
  await click('Agenda')
  assert(await f.getByRole('button',{name:'Novo horário'}).first().isDisabled())
  await p.context().setOffline(false)
  await f.locator('#aviso-rede').waitFor({state:'detached'})
  assert(await f.getByRole('button',{name:'Novo horário'}).first().isEnabled())
  console.log(width,'px · aviso de conexão, consulta da agenda e bloqueio de novas reservas durante a queda OK')
  await f.getByRole('button',{name:'Sair',exact:true}).focus()
  await p.keyboard.press('Enter')
  await p.waitForSelector('#login:visible')
  assert.deepEqual(errors,[])
  console.log(width,'px · cinco abas, perfil e saída OK')
  await p.close()
 }
}finally{
 try{docker(['rm','-fv',db])}catch{}
 await browser.close()
 server.close()
}
