// Apenas PostgreSQL temporário. Simula a API HTTP e o relógio do WhatsApp.
import assert from 'node:assert/strict'
import {execFileSync,execFile} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {criarAssistente} from './assistente.mjs'
import {consultar,confirmarVinculo} from './banco.mjs'
const db='wv-assistente-'+randomUUID()
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:['pipe','pipe','pipe']})
function sql(q,...vars){
 try{return docker(['exec','-i',db,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres',...vars],q).trim()}
 catch(e){console.error(e.stderr?.slice(0,400));throw e}
}
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
const de='5538999990101',loja=randomUUID(),p=randomUUID(),id=randomUUID()
try{
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 for(let i=0;i<80;i++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}catch{await wait(250)}
 }
 assert.doesNotMatch(ler('banco.sql'),/request\.jwt\.claim/)
 const hoje=sql("select (now() at time zone 'America/Sao_Paulo')::date")
 sql('create role authenticated;create role anon;create role service_role;'+ler('../../fase4/perfis-teste.sql')+
  execFileSync('bash',['preparar.sh'],{cwd:new URL('../nuvem/',import.meta.url),encoding:'utf8'})+
  ler('../nuvem/profissionais.sql')+ler('banco.sql')+ler('vinculo.sql')+ler('teste-vinculo.sql')+`
  insert into auth.users(id,email_confirmed_at) values ('${p}',now());
  insert into lojas(id,nome) values ('${loja}','Teste');
  insert into profissionais(loja_id,id,usuario_id,nome,dono) values ('${loja}','${p}','${p}','Lucas',true);

  insert into clientes(loja_id,nome,email) values ('${loja}','João Silva','joao@example.org');
  insert into servicos(loja_id,nome,duracao,preco) values ('${loja}','Corte',30,4500);
  alter table reservas disable trigger reservar;
  insert into reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo)
   select '${id}','${loja}','${p}',c.id,s.id,t,4500,30,5,tstzrange(t,t+interval '35 minutes')
    from clientes c,servicos s,(select '${hoje} 00:00-03'::timestamptz t) x;
  alter table reservas enable trigger reservar;`)
 assert.equal(sql("select has_function_privilege('authenticated','public.wv_whatsapp(text,text,jsonb)','execute') or has_function_privilege('anon','public.wv_whatsapp(text,text,jsonb)','execute')"),'f')
 process.env.SUPABASE_URL='https://abcdefghijklmnopqrst.supabase.co'
 process.env.WV_SUPABASE_SECRET_KEY='sb_secret_simulado'
 let ultima
 globalThis.fetch=async(url,op)=>{
  if(url.endsWith('/rpc/wv_confirmar_whatsapp')){
   const {telefone,codigo}=JSON.parse(op.body)
   const r=sql("begin;set local role service_role;select public.wv_confirmar_whatsapp(:'tel',:'codigo');commit;",'-v','tel='+telefone,'-v','codigo='+codigo)
   return Response.json(r==='t')
  }
  assert.equal(url,process.env.SUPABASE_URL+'/rest/v1/rpc/wv_whatsapp')
  const {telefone,acao,dados}=JSON.parse(op.body)
  if(acao==='confirmar')ultima=dados
  const r=sql("begin;set local role service_role;select coalesce(public.wv_whatsapp(:'tel',:'acao',:'dados'::jsonb),'null'::jsonb);commit;",'-v','tel='+telefone,'-v','acao='+acao,'-v','dados='+JSON.stringify(dados))
  return new Response(r)
 }
 const iniciar=()=>criarAssistente({consultar,confirmarVinculo,persistir:true,agora:()=>Date.parse(hoje+'T17:00:00-03:00')})
 let bot=iniciar()
 const msg=body=>bot({from:de,id:randomUUID(),type:'text',text:{body}})
 const escolher=payload=>bot({from:de,id:randomUUID(),type:'interactive',interactive:{type:'button_reply',button_reply:payload.interactive.action.buttons[0].reply}})
 assert.equal(await consultar('5538999990102','agenda',{date:hoje}),null)
 const painel=acao=>JSON.parse(sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${p}';
  set local request.jwt.claims='{"aal":"aal2"}';
  select public.wv_meu_whatsapp('${acao}','${acao==='iniciar'?JSON.stringify({telefone:de}):'{}'}');commit;`))
 assert.equal(await msg('Métricas'),null)
 const {codigo}=painel('iniciar')
 assert.equal(await confirmarVinculo('5538999990102',codigo),false)
 assert.match((await msg('Vincular '+codigo)).text.body,/vinculado/i)
 assert.equal(await msg('Vincular '+codigo),null)
 assert.equal(painel('ler').ativo,true)
 const antigo=await msg('João das 00h faltou')
 const anterior=await consultar(de,'agenda',{date:hoje})
 assert.equal(painel('revogar').ativo,false)
 assert.equal(await msg('Métricas'),null)
 sql("update wv_interno.desafios_whatsapp set criado_em=now()-interval '2 minutes'")
 assert.match((await msg('Vincular '+painel('iniciar').codigo)).text.body,/vinculado/i)
 assert.match((await escolher(antigo)).text.body,/venceu/)
 assert.equal(await consultar(de,'cadastrar',{profissional:p,vinculo:anterior.vinculo,id:randomUUID(),name:'Cliente',contact:'nome@example.org'}),null)
 assert.equal(sql("select count(*) from wv_interno.botoes_whatsapp"),'0')
 assert.equal(sql("select bool_or(has_table_privilege(r,'wv_interno.botoes_whatsapp',a)) from unnest(array['anon','authenticated','service_role']) r cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) a"),'f')
 const duplo=await msg('Concluir às 00h')
 const botao=duplo.interactive.action.buttons[0].reply.id
 const vinculo=(await consultar(de,'agenda',{date:hoje})).vinculo
 const args=JSON.stringify({vinculo,botao,eventId:randomUUID()})
 const tentar=`select public.wv_whatsapp('${de}','confirmar','${args}')`
 assert.equal(sql(`begin;set local role service_role;${tentar}->>'status';rollback;`),'concluido')
 assert.equal(sql('select count(*) from recebimentos'),'0')
 assert.equal(sql('select count(*) from wv_interno.botoes_whatsapp'),'1')
 // Simular erro depois da mudança, ao preparar o botão Desfazer.
 sql('alter table wv_interno.botoes_whatsapp add constraint falha_simulada check (not desfazer)')
 sql(`do $$begin
  perform public.wv_whatsapp('${de}','confirmar','${args}');
  raise exception 'A confirmação deveria falhar';
 exception when check_violation then null; end$$;`)
 assert.equal(sql("select status from reservas"),'agendado')
 assert.equal(sql('select count(*) from recebimentos'),'0')
 assert.equal(sql('select count(*) from wv_interno.eventos_whatsapp'),'0')
 assert.equal(sql('select count(*) from wv_interno.botoes_whatsapp'),'1')
 sql('alter table wv_interno.botoes_whatsapp drop constraint falha_simulada')
 const consumir=()=>new Promise((resolve,reject)=>execFile('docker',['exec',db,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-c',
  `set role service_role;select public.wv_whatsapp('${de}','confirmar','${JSON.stringify({vinculo,botao,eventId:randomUUID()})}') is not null`],(e,out)=>e?reject(e):resolve(out.trim())))
 assert.deepEqual((await Promise.all([consumir(),consumir()])).sort(),['f','t'])
 assert.equal(sql('select count(*) from recebimentos'),'1')
 const desfazer=sql("select opcoes->0->>'id' from wv_interno.botoes_whatsapp")
 assert.equal((await consultar(de,'confirmar',{vinculo,botao:desfazer,eventId:randomUUID()})).undo,true)
 assert.equal(sql('select count(*) from recebimentos'),'0')
 const vencido=await msg('João das 00h faltou')
 sql("update wv_interno.botoes_whatsapp set vence=now()-interval '1 minute'")
 assert.match((await escolher(vencido)).text.body,/venceu/)
 const cancelado=await msg('João das 00h faltou')
 bot=iniciar()
 assert.match((await msg('Cancelar')).text.body,/cancelado/)
 assert.match((await escolher(cancelado)).text.body,/venceu/)
 const anteriorPedido=await msg('Concluir às 00h')
 const pedido=await msg('João das 00h faltou')
 bot=iniciar()
 assert.match((await escolher(anteriorPedido)).text.body,/venceu/)
 assert.equal(sql('select status from reservas'),'agendado')
 const falta=await escolher(pedido)
 assert.equal(sql('select status from reservas'),'falta')
 assert.match((await msg('Métricas')).text.body,/Faltas: 1[\s\S]*Faturamento: R\$\s*0,00/)
 const reenvio=await consultar(de,'confirmar',ultima)
 assert.equal(reenvio.status,'falta')
 assert.equal(reenvio.desfazer,falta.interactive.action.buttons[0].reply.id)
 assert.equal(await consultar(de,'confirmar',{...ultima,botao:randomUUID()}),null)
 assert.equal(await consultar(de,'confirmar',{...ultima,vinculo:randomUUID()}),null)
 bot=iniciar()
 assert.match((await escolher(pedido)).text.body,/venceu/)
 await escolher(falta)
 assert.equal(sql('select status from reservas'),'agendado')
 const cobranca=await msg('Concluir às 00h')
 const repetir={from:de,id:randomUUID(),type:'interactive',interactive:{type:'button_reply',button_reply:cobranca.interactive.action.buttons[0].reply}}
 const recebido=await bot(repetir)
 bot=iniciar()
 assert.deepEqual(await bot(repetir),recebido)
 assert.equal(sql('select count(*) from recebimentos'),'1')
 const total=()=>sql(`begin; set local request.jwt.claim.sub='${p}'; select faturamento from relatorio_diario;commit;`)
 assert.equal(total(),'4500')
 assert.match((await msg('Métricas de hoje')).text.body,/45,00/)
 for(const frase of ['Métricas da semana','Métricas do mês','Métricas de '+hoje.split('-').reverse().join('/')]){
  assert.match((await msg(frase)).text.body,/Atendimentos: 1[\s\S]*Recebido desses serviços: R.\s45,00/)
 }
 const intervalo={inicio:hoje,fim:hoje}
 assert.deepEqual(await consultar(de,'metricas',intervalo),{atendimentos:1,faturamento:4500,recebido:4500,faltas:0,cancelamentos:0})
 assert.equal(await consultar('5538999990102','metricas',intervalo),null)
 for(const dados of [{},{...intervalo,profissional:p},{...intervalo,inicio:'2025-02-29'},{...intervalo,inicio:'2000-01-01'},{...intervalo,fim:'9999-12-31'}]){
  assert.deepEqual(await consultar(de,'metricas',dados),{invalido:true})
 }
 await escolher(recebido)
 assert.match((await bot(repetir)).text.body,/venceu/)
 assert.equal(sql('select count(*) from recebimentos'),'0')
 assert.equal(total(),'0')
 const atual=(await consultar(de,'agenda',{date:hoje})).bookings[0]
 assert.equal(await consultar(de,'alterar',{...ultima,version:atual.version,undo:false,status:'falta'}),null)
 assert.equal(sql('select status from reservas'),'agendado')
 assert.equal(sql('select count(*) from wv_interno.movimentos'),'6')
 assert.equal(sql(`select count(*) from wv_interno.movimentos where autor is distinct from '${p}'`),'0')
 const semContato=await msg('Novo cliente Ana Silva, (38) 99999-0123')
 assert.doesNotMatch(sql('select row_to_json(b) from wv_interno.botoes_whatsapp b'),/Ana|38999990123/)
 bot=iniciar()
 assert.match((await escolher(semContato)).text.body,/venceu/)
 const novo=await msg('Novo cliente Ana Silva, (38) 99999-0123')
 assert.equal(sql('select count(*) from clientes'),'1')
 assert.doesNotMatch(novo.interactive.body.text,/99999/)
 assert.match((await escolher(novo)).text.body,/cadastrad/)
 assert.equal(sql("select count(*) from clientes where telefone='+5538999990123' and cadastrado_por is not null"),'1')
 const repetido=await msg('Novo cliente Ana, 38999990123')
 assert.match((await escolher(repetido)).text.body,/Confira/)
 await escolher(await msg('Novo cliente Davi, davi@example.org'))
 assert.equal(sql('select count(*) from clientes'),'3')
 // Entre 21h e 24h a data UTC é a seguinte. O relatório usa a data da barbearia.
 const colega=randomUUID()
 sql(`insert into auth.users(id,email_confirmed_at) values ('${colega}',now());
 insert into profissionais(loja_id,id,usuario_id,nome) values ('${loja}','${colega}','${colega}','Colega');
 alter table reservas disable trigger reservar;
 insert into reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo,status)
 select loja_id,prof,cliente_id,servico_id,t,valor,30,0,tstzrange(t,t+interval '30 minutes'),estado
 from reservas cross join (values
  ('${p}'::uuid,'${hoje} 00:00-03'::timestamptz-interval '1 hour',2570,'concluido'),
  ('${p}'::uuid,'${hoje} 00:00-03'::timestamptz-interval '3 hours',2500,'cancelado'),
  ('${colega}'::uuid,'${hoje} 00:00-03'::timestamptz-interval '1 hour',5590,'concluido')
 ) amostra(prof,t,valor,estado) where id='${id}';
 alter table reservas enable trigger reservar;`)
 const ontem=new Date(Date.parse(hoje)-86400000).toISOString().slice(0,10)
 assert.deepEqual(await consultar(de,'metricas',{inicio:ontem,fim:ontem}),{atendimentos:1,faturamento:2570,recebido:0,faltas:0,cancelamentos:1})
 assert.match((await msg('Métricas de ontem')).text.body,/Cancelamentos: 1[\s\S]*Faturamento: R.\s25,70/)
 assert.deepEqual(await consultar(de,'metricas',intervalo),{atendimentos:0,faturamento:0,recebido:0,faltas:0,cancelamentos:0})
 // A resposta fica no banco ao reiniciar antes de enviar à Meta.
 const escolherComFila=async pedido=>{
  const acao={vinculo,botao:pedido.interactive.action.buttons[0].reply.id,eventId:randomUUID()}
  assert.deepEqual(await consultar(de,'confirmar_fila',acao),{enfileirado:true})
  assert.deepEqual(await consultar(de,'confirmar_fila',acao),{enfileirado:true})
 }
 await escolherComFila(await msg('Concluir às 00h'))
 assert.equal(sql("select count(*) from wv_interno.respostas_whatsapp"),'1')
 assert.equal(sql("select count(*) from recebimentos"),'1')
 assert.doesNotMatch(sql('select row_to_json(q) from wv_interno.respostas_whatsapp q'),/João|5538999990101|wamid/)
 assert.equal(sql("select bool_or(has_function_privilege(r,'public.wv_respostas(uuid)','EXECUTE') or has_table_privilege(r,'wv_interno.respostas_whatsapp','SELECT')) from unnest(array['anon','authenticated']) r"),'f')
 const retirar=()=>new Promise((resolve,reject)=>execFile('docker',['exec',db,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-c',
  "set role service_role;select public.wv_respostas(null)"],(e,out)=>e?reject(e):resolve(out.trim()?JSON.parse(out):null)))
 const lote=(await Promise.all([retirar(),retirar()])).filter(Boolean)
 assert.equal(lote.length,1)
 const [item]=lote
 assert.equal(item.telefone,de)
 assert.equal(item.status,'concluido')
 assert.equal(item.paid,true)
 assert.equal(await retirar(),null)
 assert.equal(sql("select estado from wv_interno.respostas_whatsapp"),'incerta')
 assert.equal(sql(`set role service_role;select public.wv_respostas('${item.chave}')`),'true')
 assert.equal(sql("select estado from wv_interno.respostas_whatsapp"),'aceita')
 const voltar=async()=>consultar(de,'confirmar_fila',{vinculo,botao:sql("select opcoes->0->>'id' from wv_interno.botoes_whatsapp"),eventId:randomUUID()})
 assert.deepEqual(await voltar(),{enfileirado:true})
 assert.equal(sql("select count(*) from recebimentos"),'0')
 await escolherComFila(await msg('João das 00h faltou'))
 assert.equal((await retirar()).status,'falta')
 assert.equal(await retirar(),null)
 await voltar()
 sql("update wv_interno.respostas_whatsapp set vence=now()-interval '1 second'")
 assert.equal(await retirar(),null)
 assert.equal(sql("select count(*) from wv_interno.respostas_whatsapp"),'0')
 await escolherComFila(await msg('João das 00h faltou'))
 sql('update profissionais set usuario_id=null')
 assert.equal(sql("select count(*) from wv_interno.respostas_whatsapp"),'0')
 assert.equal(await retirar(),null)
 assert.equal(await msg('Métricas de hoje'),null)
 console.log('PostgreSQL local + adaptador + assistente OK · acesso, confirmação, falta, duplicata, pagamento, faturamento, métricas por período e isolamento, desfazer, clientes por e-mail e telefone e revogação')
}finally{docker(['rm','-fv',db])}
