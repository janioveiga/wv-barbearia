// Apenas PostgreSQL temporário. Simula a API HTTP e o relógio do WhatsApp.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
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
  if(acao==='alterar')ultima=dados
  const r=sql("begin;set local role service_role;select coalesce(public.wv_whatsapp(:'tel',:'acao',:'dados'::jsonb),'null'::jsonb);commit;",'-v','tel='+telefone,'-v','acao='+acao,'-v','dados='+JSON.stringify(dados))
  return new Response(r)
 }
 const bot=criarAssistente({consultar,confirmarVinculo,agora:()=>Date.parse(hoje+'T17:00:00-03:00')})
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
 const pedido=await msg('João das 00h faltou')
 assert.equal(sql('select status from reservas'),'agendado')
 const falta=await escolher(pedido)
 assert.equal(sql('select status from reservas'),'falta')
 assert.match((await msg('Métricas')).text.body,/Faltas: 1[\s\S]*Faturamento: R\$\s*0,00/)
 assert.deepEqual(await consultar(de,'alterar',ultima),{conflict:true})
 await escolher(falta)
 assert.equal(sql('select status from reservas'),'agendado')
 const recebido=await escolher(await msg('Concluir às 00h'))
 assert.equal(sql('select count(*) from recebimentos'),'1')
 const total=()=>sql(`begin; set local request.jwt.claim.sub='${p}'; select faturamento from relatorio_diario;commit;`)
 assert.equal(total(),'4500')
 assert.match((await msg('Métricas de hoje')).text.body,/45,00/)
 await escolher(recebido)
 assert.equal(sql('select count(*) from recebimentos'),'0')
 assert.equal(total(),'0')
 const atual=(await consultar(de,'agenda',{date:hoje})).bookings[0]
 assert.deepEqual(await consultar(de,'alterar',{...ultima,version:atual.version,undo:false,status:'falta'}),{conflict:true})
 assert.equal(sql('select status from reservas'),'agendado')
 assert.equal(sql('select count(*) from wv_interno.movimentos'),'4')
 const novo=await msg('Novo cliente Ana Silva, (38) 99999-0123')
 assert.equal(sql('select count(*) from clientes'),'1')
 assert.doesNotMatch(novo.interactive.body.text,/99999/)
 assert.match((await escolher(novo)).text.body,/cadastrad/)
 assert.equal(sql("select count(*) from clientes where telefone='+5538999990123' and cadastrado_por is not null"),'1')
 const repetido=await msg('Novo cliente Ana, 38999990123')
 assert.match((await escolher(repetido)).text.body,/Confira/)
 await escolher(await msg('Novo cliente Davi, davi@example.org'))
 assert.equal(sql('select count(*) from clientes'),'3')
 sql('update profissionais set usuario_id=null')
 assert.equal(await msg('Métricas de hoje'),null)
 console.log('PostgreSQL local + adaptador + assistente OK · acesso, confirmação, falta, duplicata, pagamento, faturamento, desfazer, clientes por e-mail e telefone e revogação')
}finally{docker(['rm','-fv',db])}
