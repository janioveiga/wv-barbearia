// Sessões isoladas usam o servidor e as funções reais em um banco descartável.
// A autenticação e o transporte até o PostgreSQL são simulados. Não usa a nuvem.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {setTimeout as esperar} from 'node:timers/promises'
import {iniciar} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co',key='sb_publishable_teste'
const servidor=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key},0,{equipe:true})
await once(servidor,'listening')
const base='http://localhost:'+servidor.address().port
const db='wv-equipe-'+randomUUID()
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:'pipe'})
const sql=(q,...args)=>docker(['exec','-i',db,'psql','-XqAt','-U','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose',...args],q).trim()
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
const schema=ler('../../fase4/perfis-teste.sql')+
 execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname,encoding:'utf8'})+
 ler('profissionais.sql')
const permitidas=['wv_meu_perfil','wv_turno','wv_historico_turno','wv_salvar_turno','wv_estado','wv_servicos','wv_clientes','wv_agenda',
 'wv_pausas','wv_profissionais','wv_convite_equipe']
let browser,criado=false
async function pagina(width,uid,email,erros,chamadas){
 const p=await browser.newPage({viewport:{width,height:820},locale:'pt-BR',timezoneId:'America/Sao_Paulo'})
 p.on('pageerror',e=>erros.push(e.message))
 p.setDefaultTimeout(8000)
 let sessao
 await p.route('**/*',async rota=>{
  const req=rota.request(),{origin,pathname}=new URL(req.url())
  if(origin===base)return rota.continue()
  const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'apikey,authorization,content-type'}
  const responder=(json,status=200)=>rota.fulfill({headers,contentType:'application/json',body:JSON.stringify(json),status})
  try{
   assert.equal(origin,url)
   if(req.method()==='OPTIONS')return responder({})
   assert.equal(req.method(),'POST')
   assert.equal(req.headers().apikey,key)
   if(pathname==='/auth/v1/token'){
    assert.equal(req.postDataJSON().email,email)
    sessao=randomUUID()
    return responder({access_token:sessao,user:{id:uid,email}})
   }
   assert(sessao&&req.headers().authorization==='Bearer '+sessao)
   if(pathname==='/auth/v1/logout'){sessao=null;return responder({})}
   const rpc=pathname.split('/').at(-1)
   assert(permitidas.includes(rpc)&&pathname==='/rest/v1/rpc/'+rpc)
   chamadas.push(rpc)
   const vars=['-v','uid='+uid]
   const parametros=Object.entries(req.postDataJSON()).map(([nome,valor])=>{
    assert(['unidade','profissional','acao','dados','convite'].includes(nome))
    vars.push('-v',nome+'='+(typeof valor==='object'?JSON.stringify(valor):valor))
    return nome+" => :'"+nome+"'"
   })
   const resposta=sql(`begin;set local role authenticated;set local request.jwt.claim.sub=:'uid';
      select public.${rpc}(${parametros.join(',')});commit;`,...vars)
   return responder(resposta ? JSON.parse(resposta) : null)
  }catch(e){
   if(pathname==='/rest/v1/rpc/wv_convite_equipe'&&/ERROR:\s+42501:/.test(e.stderr||'')){
    chamadas.push('convite_invalido')
    return responder({code:'42501'},403)
   }
   erros.push(e.stderr?.split('\n')[0]||e.message)
   console.error(erros.at(-1))
   return responder({},500)
  }
 })
 return p
}
async function entrar(p,email){
 await p.fill('#login [name=email]',email)
 await p.fill('#login [name=password]','acesso-ficticio')
 await p.click('#login button')
}
async function semExcesso(alvo){
 for(const seletor of ['#sheet[open]','#lista-profissionais','.resultado-equipe']){
  const no=alvo.locator(seletor).first()
  if(await no.isVisible())assert(await no.evaluate(n=>n.scrollWidth<=n.clientWidth+1),seletor)
 }
 assert(await alvo.locator('body').evaluate(body=>body.scrollWidth<=body.ownerDocument.documentElement.clientWidth))
}
try{
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 criado=true
 for(let i=0;i<100;i++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}
  catch(e){if(i===99)throw e;await esperar(300)}
 }
 sql('create role anon;create role authenticated;\n'+schema)
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 // Registros passados, apenas no banco descartável, sem depender do horário atual.
 function receber(loja,usuario,valor,nome){
  sql(`begin;
   set local timezone='America/Sao_Paulo';
   alter table reservas disable trigger reservar;
   insert into clientes(loja_id,nome,email) values ('${loja}','${nome}','${usuario}@example.org');
   insert into servicos(loja_id,nome,preco,duracao) values ('${loja}','Serviço ${nome}',${valor},30);
   with inserida as (
    insert into reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
    select p.loja_id,p.id,c.id,s.id,current_date,'concluido',s.preco,s.duracao,0,
     tstzrange(current_date::timestamptz,current_date::timestamptz+interval '30 minutes')
    from profissionais p join clientes c on c.loja_id=p.loja_id join servicos s on s.loja_id=p.loja_id
    where p.loja_id='${loja}' and p.usuario_id='${usuario}' and c.nome='${nome}' and s.nome='Serviço ${nome}'
    returning id
   ) insert into recebimentos(reserva_id) select id from inserida;
   alter table reservas enable trigger reservar;
   commit;`)
 }
 const outra=randomUUID(),outroDono=randomUUID()
 sql(`insert into auth.users(id,email,email_confirmed_at) values ('${outroDono}','outra@example.org',now());
  insert into lojas(id,nome) values ('${outra}','Outra');
  insert into profissionais(loja_id,usuario_id,nome,dono) values ('${outra}','${outroDono}','Outra equipe',true);`)
 receber(outra,outroDono,99999,'Externo')
 for(const width of [320,1366]){
  const dono=randomUUID(),barbeiro=randomUUID(),terceiro=randomUUID(),loja=randomUUID()
  const email=uid=>uid+'@example.org'
  sql(`insert into auth.users(id,email,email_confirmed_at) values
    ${[dono,barbeiro,terceiro].map(uid=>"('"+uid+"','"+email(uid)+"',now())").join(',')};
   insert into lojas(id,nome) values ('${loja}','WV');
   insert into profissionais(loja_id,usuario_id,nome,dono) values ('${loja}','${dono}','Lucas',true);`)
  receber(loja,dono,4050,'Augusto')
  sql(`insert into despesas(loja_id,descricao,categoria,valor,data)
    values ('${loja}','Lâminas','Produtos',1250,(now() at time zone 'America/Sao_Paulo')::date)`)
  const erros=[],chamadas=[]
  const p=await pagina(width,dono,email(dono),erros,chamadas)
  const f=p.frameLocator('#painel')
  const aba=(frame,name)=>frame.locator('nav').getByRole('button',{name,exact:true}).click()
  const lista=f.locator('#lista-profissionais')
  const pessoa=nome=>lista.locator('.pessoa-equipe').filter({hasText:nome})
  const form=f.locator('#form-profissional')
  async function salvar(nome,uid){
   if(uid)await f.locator('#novo-profissional').click()
   await form.locator('[name=nome]').fill(nome)
   if(uid)await form.locator('[name=email]').fill(email(uid))
   await semExcesso(f)
   await form.locator('button[type=submit]').click()
   await pessoa(nome).waitFor()
   await semExcesso(f)
  }
  const perfil=uid=>sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';
   select public.wv_meu_perfil() is not null;commit;`)
  async function revogar(nome){
   await pessoa(nome).locator('.revogar-profissional').click()
   await f.locator('#confirmar-revogacao').waitFor()
   await semExcesso(f)
   await f.locator('#confirmar-revogacao').click()
   await pessoa(nome).waitFor({state:'detached'})
   await semExcesso(f)
  }
  async function responderConvite(uid,nome,decisao){
   const feitas=[]
   const convidado=await pagina(width,uid,email(uid),erros,feitas)
   try{
    await convidado.goto(base)
    await entrar(convidado,email(uid))
    await convidado.locator('#aceitar-equipe').waitFor()
    await convidado.locator('#recusar-equipe').waitFor()
    await semExcesso(convidado)
    assert((await convidado.innerText('body')).includes(nome))
    assert.equal(await convidado.locator('#painel').count(),0)
    assert.equal(perfil(uid),'f')
    assert.deepEqual(feitas,['wv_meu_perfil','wv_convite_equipe'])
    // Cancelar com a revisão aberta e emitir outro convite não autoriza aceitar o novo pelo antigo.
    if(decisao==='cancelar'){
     await revogar(nome)
     assert.equal(perfil(uid),'f')
     await salvar(nome,uid)
    }
    if(width===320&&decisao==='aceitar')await convidado.screenshot({path:'/tmp/wv-aceitar-equipe.png'})
    await convidado.click(decisao==='recusar'?'#recusar-equipe':'#aceitar-equipe')
    await convidado.locator(decisao==='aceitar'?'#painel':'#login button:enabled').waitFor()
    assert.equal(perfil(uid),decisao==='aceitar'?'t':'f')
    assert.equal(feitas.includes('convite_invalido'),decisao==='cancelar')
    assert.equal(feitas.filter(n=>n==='wv_convite_equipe').length,2)
   }finally{await convidado.close()}
  }
  async function atualizar(){
   await f.locator('#gerir-equipe').click()
   await f.locator('#gerir-equipe').click()
   await pessoa('Lucas').waitFor()
  }
  try{
   await p.goto(base)
   await entrar(p,email(dono))
   await aba(f,'Ajustes')
   await f.locator('#gerir-equipe').click()
   await pessoa('Lucas').waitFor()
   assert.equal(await pessoa('Lucas').locator('.revogar-profissional').count(),0)
   await salvar('André',barbeiro)
   assert.equal(perfil(barbeiro),'f','O convite não deve liberar acesso antes do aceite')
   assert.equal(await pessoa('André').locator('.editar-profissional').count(),0)
   await responderConvite(barbeiro,'André','cancelar')
   await responderConvite(barbeiro,'André','recusar')
   await atualizar()
   assert.equal(await pessoa('André').count(),0)
   await salvar('André',barbeiro)
   await salvar('Pedro',terceiro)
   assert.equal(await f.locator('#novo-profissional').count(),0)
   assert.equal(perfil(terceiro),'f')
   await responderConvite(barbeiro,'André','aceitar')
   await responderConvite(terceiro,'Pedro','aceitar')
   await atualizar()
   assert.equal(await lista.locator('.pessoa-equipe').count(),3)
   assert.equal(await f.locator('#novo-profissional').count(),0)
   await pessoa('André').locator('.editar-profissional').click()
   await salvar('Mateus')
   assert.equal(sql(`select count(*) from profissionais where loja_id='${loja}'`),'3')
   assert.equal(sql(`select nome from profissionais where usuario_id='${barbeiro}' and not dono`),'Mateus')
   assert.equal(await pessoa('André').count(),0)
   assert.doesNotMatch(await lista.innerText(),/Outra equipe|@example.org/)
   if(width===1366)await lista.screenshot({path:'/tmp/wv-gestao.png'})
   receber(loja,barbeiro,2525,'Caio')
   await aba(f,'Agenda')
   await f.locator('#ver-agendas').click()
   const agendasDia=f.locator('#agendas-dia')
   await agendasDia.getByText('Caio',{exact:true}).waitFor()
   assert.match(await agendasDia.innerText(),/Augusto/)
   assert.doesNotMatch(await agendasDia.innerText(),/Externo|@example.org/)
   await semExcesso(f)
   await f.locator('.laterWeek').click()
   await agendasDia.getByText('Nenhuma reserva neste dia.').first().waitFor()
   assert.doesNotMatch(await agendasDia.innerText(),/Caio|Augusto/)
   await aba(f,'Métricas')
   await f.locator('.periods').getByRole('button',{name:'Hoje',exact:true}).click()
   await f.locator('#resumo-equipe').click()
   const resumo=f.locator('.resultado-equipe')
   await resumo.locator('.total-recebido').waitFor()
   assert.match(await resumo.locator('.total-recebido').innerText(),/65,75/)
   const detalhes=await resumo.innerText()
   for(const dado of ['Lucas','Mateus','Pedro','40,50','25,25'])assert(detalhes.includes(dado),dado)
   assert.doesNotMatch(detalhes,/Externo|Outra equipe|999,99|@example.org/)
   const agendas=await resumo.locator('.agenda-profissional').allTextContents()
   assert(agendas.some(t=>t.includes('Augusto')))
   assert(agendas.some(t=>t.includes('Caio')))
   await semExcesso(f)
   assert.match(await resumo.locator('.metBalance h2').innerText(),/53,25/)
   assert.match(await resumo.locator('.saldo-equipe').innerText(),/53,25/)
   await f.locator('#notice').filter({hasText:/Nome atualizado/}).waitFor({state:'hidden'})
   if(width===1366){
    await p.setViewportSize({width,height:1620})
    await resumo.locator('.total-recebido').scrollIntoViewIfNeeded()
    await p.screenshot({path:'/tmp/wv-painel-equipe.png'})
   }
   await resumo.screenshot({path:'/tmp/wv-resumo-'+width+'.png'})
   for(const periodo of ['Semana','Mês']){
    await f.locator('.periods').getByRole('button',{name:periodo,exact:true}).click()
    await resumo.locator('.total-recebido').waitFor()
    assert.match(await resumo.locator('.total-recebido').innerText(),/65,75/)
    assert.match(await resumo.locator('.metBalance h2').innerText(),/53,25/)
    await semExcesso(f)
   }
   await f.locator('#resumo-equipe').click()
   assert.equal(await f.locator('.metBalance,.metCosts,.saldo-equipe').count(),0)
   assert.match(await f.locator('.metRevenue h2').innerText(),/40,50/)
   const chamadasIndividuais=[]
   const q=await pagina(width,barbeiro,email(barbeiro),erros,chamadasIndividuais)
   const proprio=q.frameLocator('#painel')
   await q.goto(base)
   await entrar(q,email(barbeiro))
   await aba(proprio,'Ajustes')
   assert.equal(await proprio.locator('#gerir-equipe').count(),0)
   await proprio.getByRole('button',{name:'Editar turno'}).click()
   await proprio.locator('[name=weekly]').check()
   await proprio.locator('[name=work0]').uncheck()
   await proprio.locator('[name=start1]').fill('08:00')
   await semExcesso(proprio)
   await proprio.getByRole('button',{name:'Salvar horários'}).click()
   await proprio.locator('dialog').waitFor({state:'hidden'})
   assert(chamadasIndividuais.includes('wv_salvar_turno'))
   await q.reload()
   await entrar(q,email(barbeiro))
   await aba(proprio,'Ajustes')
   await proprio.getByRole('button',{name:'Editar turno'}).click()
   assert(chamadasIndividuais.includes('wv_historico_turno'))
   const painelBarbeiro=await (await q.locator('#painel').elementHandle()).contentFrame()
   assert.equal(await painelBarbeiro.evaluate(()=>shiftHistory.at(-1).week[1].start),480)
   assert(await proprio.locator('[name=weekly]').isChecked())
   assert(!await proprio.locator('[name=work0]').isChecked())
   assert.equal(await proprio.locator('[name=start1]').inputValue(),'08:00')
   await proprio.getByRole('button',{name:'Fechar',exact:true}).click()
   console.log(width,'px · escala do barbeiro preservada após novo login no banco temporário')
   await aba(proprio,'Agenda')
   assert.equal(await proprio.locator('#ver-agendas').count(),0)
   await aba(proprio,'Métricas')
   assert.equal(await proprio.locator('#resumo-equipe').count(),0)
   assert.match(await proprio.locator('.metRevenue h2').innerText(),/25,25/)
   assert(!chamadasIndividuais.includes('wv_profissionais'))
   await aba(f,'Ajustes')
   await f.locator('#gerir-equipe').click()
   await revogar('Mateus')
   assert.equal(perfil(barbeiro),'f')
   await f.locator('#novo-profissional').waitFor()
   await q.evaluate(()=>window.dispatchEvent(new Event('focus')))
   await q.locator('#login button:enabled').waitFor()
   assert.equal(await q.locator('#painel').count(),0)
   assert.equal(await q.inputValue('#login [name=password]'),'')
   await entrar(q,email(barbeiro))
   await q.locator('#login button:enabled').waitFor()
   assert.equal(await q.locator('#painel').count(),0)
   assert.equal(await q.isVisible('#aceitar-equipe'),false)
   assert.equal(sql(`select count(*) from reservas r join recebimentos pg on pg.reserva_id=r.id
    where r.loja_id='${loja}'`),'2')
   await aba(f,'Métricas')
   await f.locator('#resumo-equipe').click()
   await resumo.locator('.total-recebido').waitFor()
   assert.match(await resumo.locator('.total-recebido').innerText(),/65,75/)
   assert.deepEqual(erros,[])
   await q.close()
   await p.close()
   console.log(width+' px · convites, cancelamento, recusa, aceite, revogação e histórico, limite de três, edição, agenda, dia, semana, mês, recebidos R$ 65,75, lucro R$ 53,25, isolamento da loja e perfil individual OK')
  }catch(e){
   if(!p.isClosed())console.error((await f.locator('body').innerText()).slice(-1000))
   console.error(erros)
   throw e
  }
 }
}finally{
 await browser?.close()
 if(criado)docker(['rm','-fv',db])
 servidor.close()
}
