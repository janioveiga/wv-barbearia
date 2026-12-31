// Banco descartável, sem rede e sem chamadas à Meta. Datas e telefones fictícios.
import assert from 'node:assert/strict'
import {execFileSync,execFile} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
const db='wv-avisos-'+randomUUID()
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:'pipe'})
const args=['exec','-i',db,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres']
function sql(q){
 try{return docker(args,q).trim()}catch(e){throw Error(e.stderr.slice(0,700))}
}
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
const loja=randomUUID(),p=randomUUID(),cliente=randomUUID(),s=randomUUID(),r=randomUUID(),outro=randomUUID()
const de='5538999990123',para='5538999990111'
const rpc=(uid,nome,acao,dados={},aal='aal1')=>JSON.parse(sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claims='{"aal":"${aal}"}';select public.wv_${nome}('${acao}','${JSON.stringify(dados)}');commit;`))
const prox="set role service_role; select coalesce(public.wv_proximo_aviso(),'null'::jsonb)"
const next=()=>JSON.parse(sql(prox))
const juntos=()=>Promise.all([1,2].map(()=>new Promise((resolve,reject)=>execFile('docker',[...args,'-c',prox],(e,res)=>e?reject(e):resolve(JSON.parse(res))))))
const saida=(id,ok)=>sql(`set role service_role;select public.wv_resultado_aviso('${id}',${ok})`)
const padrao={summary:false,reminder:false,alerts:false,morning:480,minutes:15}
const salvar=op=>rpc(p,'avisos','salvar',{...padrao,...op})
const saldo=()=>rpc(p,'avisos','orcamento',{},'aal2')
const definir=(tetoCentavos,tarifaCentavos)=>rpc(p,'avisos','definir_orcamento',{tetoCentavos,tarifaCentavos},'aal2')
const consentir=enabled=>rpc(cliente,'lembretes','salvar',{enabled})
function hora(valor){
 sql(`create or replace function wv_interno.agora_aviso() returns timestamptz language sql stable set search_path='' as $$select '2030-04-01 ${valor}-03'::timestamptz$$`)
}
const mudar=(tempo,status='agendado')=>{
 sql(`update reservas set inicio='${tempo}-03',periodo=tstzrange('${tempo}-03','${tempo}-03'::timestamptz+interval '30 min'),status='${status}',versao=gen_random_uuid() where id='${r}'`)
}
try{
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 for(let i=0;i<80;i++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}catch{await wait(250)}
 }
 sql('create role anon;create role authenticated;create role service_role;'+ler('../../fase4/perfis-teste.sql')+
  execFileSync('bash',['preparar.sh'],{cwd:new URL('../nuvem/',import.meta.url),encoding:'utf8'})+
  ler('../nuvem/autoatendimento.sql')+ler('../nuvem/profissionais.sql')+ler('banco.sql')+ler('vinculo.sql')+ler('avisos.sql')+ler('avisos.sql')+`
  insert into auth.users(id,email_confirmed_at,phone) values ('${p}',now(),null),('${cliente}',now(),'${para}'),('${outro}',now(),null);
  insert into lojas(id,nome) values ('${loja}','Teste');
  insert into profissionais(loja_id,id,usuario_id,nome,dono) values ('${loja}','${p}','${p}','Lucas',true),('${loja}','${outro}','${outro}','Pedro',false);
  insert into wv_interno.numeros_equipe(telefone,profissional_id,loja_id) values ('${de}','${p}','${loja}');
  insert into clientes(id,loja_id,nome,usuario_id,telefone) values ('${cliente}','${loja}','Teste','${cliente}','+${para}');
  insert into servicos(loja_id,id,nome,duracao,preco) values ('${loja}','${s}','Corte',30,4500);
  alter table reservas disable trigger reservar;`)
 assert.equal(sql("select has_function_privilege('authenticated','public.wv_proximo_aviso()','execute') or has_function_privilege('anon','public.wv_avisos(text,jsonb)','execute')"),'f')
 assert.deepEqual(rpc(p,'avisos','ler'),padrao)
 assert.throws(()=>rpc(cliente,'avisos','ler'))
 assert.throws(()=>rpc(p,'lembretes','ler'))
 assert.throws(()=>salvar({morning:1440}))
 assert.throws(()=>salvar({minutes:0}))
 assert.throws(()=>salvar({minutes:121}))
 assert.throws(()=>salvar({alerts:true,profissional:outro}))
 assert.throws(()=>consentir(true))
 assert.deepEqual(rpc(cliente,'lembretes','ler'),{available:false,enabled:false})
 hora('08:00')
 const op={alerts:true,summary:true,reminder:true,minutes:20}
 salvar(op)
 assert.deepEqual(rpc(outro,'avisos','ler'),padrao)
 assert.equal(next(),null)
 sql(`insert into reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo)
 values ('${r}','${loja}','${p}','${cliente}','${s}','2030-04-01 09:00-03',4500,30,0,tstzrange('2030-04-01 09:00-03','2030-04-01 09:30-03'))`)
 assert.equal(next(),null)
 const vazio={entregues:0,falhas:0,tetoCentavos:0,tarifaCentavos:0,usadoCentavos:0,quantidade:0,limiteMensal:0,restantes:0,incompleto:false}
 assert.deepEqual(saldo(),vazio)
 for(const [usuario,nivel] of [[p,'aal1'],[outro,'aal2'],[cliente,'aal2']]){
  assert.throws(()=>rpc(usuario,'avisos','orcamento',{},nivel))
  assert.throws(()=>rpc(usuario,'avisos','definir_orcamento',{tetoCentavos:100,tarifaCentavos:7},nivel))
 }
 for(const valor of [null,-1,7.5,5001,'100',true,{},undefined]){
  assert.throws(()=>definir(valor,7))
  assert.throws(()=>definir(100,valor))
 }
 assert.throws(()=>rpc(p,'avisos','definir_orcamento',{tetoCentavos:5000,tarifaCentavos:1,mensal:100},'aal2'))
 assert.throws(()=>rpc(p,'avisos','orcamento',{loja},'aal2'))
 assert.deepEqual(definir(5000,7),{...vazio,tetoCentavos:5000,tarifaCentavos:7})
 assert.equal(next(),null) // Teto do dono não ativa a cota administrativa.
 sql("update wv_interno.limites_avisos set mensal=100")
 assert.equal(definir(0,7).restantes,0)
 assert.equal(next(),null)
 assert.equal(definir(7,0).restantes,0)
 assert.equal(next(),null)
 assert.equal(definir(5000,5000).restantes,1)
 assert.equal(definir(7,7).restantes,1)
 sql(`insert into wv_interno.envios_avisos(loja_id,chave,reservado_em) values ('${loja}','antigo','2030-04-01 00:00-03')`)
 assert.equal(saldo().incompleto,true)
 assert.equal(saldo().restantes,0)
 assert.equal(next(),null)
 sql("update wv_interno.envios_avisos set reservado_em='2030-03-31 23:59:59-03' where chave='antigo'")
 assert.equal(saldo().incompleto,false)
 assert.equal(saldo().quantidade,0)
 const primeira=(await juntos()).filter(Boolean)
 assert.equal(primeira.length,1)
 const a=primeira[0]
 assert.equal(a.phone,de)
 assert.equal(a.time,'09:00')
 assert.equal(a.date,'2030-04-01')
 assert.equal(a.custoCentavos,7)
 assert.equal(saida(a.id,false),'t')
 assert.equal(saida(a.id,true),'f')
 assert.equal(next(),null)
 assert.deepEqual(saldo(),{...vazio,tetoCentavos:7,tarifaCentavos:7,usadoCentavos:7,quantidade:1,limiteMensal:100})
 assert.equal(definir(6,1).restantes,0)
 assert.equal(next(),null)
 assert.equal(definir(20,14).restantes,0)
 assert.equal(next(),null)
 sql("update wv_interno.limites_avisos set mensal=1")
 assert.equal(definir(5000,14).restantes,0)
 assert.equal(next(),null)
 sql("update wv_interno.limites_avisos set mensal=100")
 const b=next()
 assert.deepEqual(saldo(),{...vazio,tetoCentavos:5000,tarifaCentavos:14,usadoCentavos:21,quantidade:2,limiteMensal:100,restantes:98})
 const confirmar=(id,estado)=>sql(`set role service_role;select public.wv_entrega_aviso('${id}','${estado}')`)
 assert.equal(sql("select has_function_privilege('authenticated','public.wv_entrega_aviso(uuid,text)','execute') or has_function_privilege('anon','public.wv_entrega_aviso(uuid,text)','execute')"),'f')
 assert.equal(confirmar(randomUUID(),'delivered'),'f')
 assert.equal(confirmar(a.id,'unknown'),'f')
 assert.equal(confirmar(a.id,'failed'),'t')
 assert.equal(saldo().falhas,1)
 assert.equal(confirmar(b.id,'sent'),'t')
 assert.equal(saldo().entregues,0)
 assert.equal(confirmar(b.id,'read'),'t')
 for(const antigo of ['sent','failed','delivered','read'])assert.equal(confirmar(b.id,antigo),'f')
 assert.equal(saldo().entregues,1)
 assert.equal(saldo().usadoCentavos,21)
 assert.equal(saldo().falhas,1)
 console.log('OK | Entregas e falhas por aviso, ordem invertida, duplicatas, privacidade e custos preservados')

 console.log('OK | Teto em centavos, cota administrativa, dono com segundo fator, limite simultâneo, preço histórico e reserva após falha')
 const resumo=[a,b].find(x=>x.type==='resumo')
 assert.equal(resumo.count,1)
 assert.equal([a,b].find(x=>x.type==='alteracao').change,'nova')
 assert.equal(next(),null)
 console.log('OK | Permissões, preferências, concorrência, limite mensal, bloqueio padrão, resumo, nova reserva e falha sem reenvio')
 hora('08:39')
 assert.equal(next(),null)
 hora('08:40')
 const equipe=next()
 assert.equal(equipe.type,'barbeiro')
 assert.equal(equipe.phone,de)
 assert.equal(saida(equipe.id,true),'t')
 assert.equal(next(),null)
 hora('08:45')
 assert.equal(next(),null)
 sql(`update auth.users set phone_confirmed_at=now() where id='${cliente}'`)
 assert.equal(next(),null)
 assert.deepEqual(consentir(true),{available:true,enabled:true})
 consentir(false)
 assert.equal(next(),null)
 consentir(true)
 sql(`update clientes set telefone='+5538999990001' where id='${cliente}';update clientes set telefone='+${para}' where id='${cliente}'`)
 assert.equal(next(),null)
 consentir(true)
 const emParalelo=(await juntos()).filter(Boolean)
 assert.equal(emParalelo.length,1)
 const [cl]=emParalelo
 assert.equal(cl.type,'cliente')
 assert.equal(cl.phone,para)
 assert.equal(next(),null)
 console.log('OK | Lembretes em minutos distintos, telefone confirmado, aceite, retirada e troca de contato')
 mudar('2030-04-01 10:00')
 assert.equal(next().change,'remarcada')
 hora('09:40')
 mudar('2030-04-01 10:00','cancelado')
 assert.equal(next().change,'cancelada')
 assert.equal(next(),null)
 hora('09:45')
 assert.equal(next(),null)
 mudar('2030-04-01 11:00')
 mudar('2030-04-02 11:00')
 const excluida=next()
 assert.equal(excluida.change,'cancelada')
 assert.equal(excluida.time,'11:00')
 assert.equal(next(),null)
 mudar('2030-04-01 10:05')
 sql("delete from wv_interno.numeros_equipe")
 assert.equal(next(),null)
 sql(`insert into wv_interno.numeros_equipe values ('${de}','${loja}','${p}')`)
 assert.equal(next(),null)
 salvar(op)
 sql(`update profissionais set usuario_id=null where id='${p}'`)
 assert.equal(next(),null)
 hora('09:50')
 assert.equal(next(),null)
 console.log('OK | Remarcação, cancelamento, mudança de dia, telefone removido e profissional revogado')
 sql(`update profissionais set usuario_id='${p}' where id='${p}'`)
 hora('23:50')
 mudar('2030-04-02 00:05')
 const virada=next()
 assert.equal(virada.type,'cliente')
 assert.equal(virada.date,'2030-04-02')
 assert.equal(virada.time,'00:05')
 assert.equal(next(),null)
 sql(`update auth.users set phone_confirmed_at=now() where id='${cliente}'`)
 mudar('2030-04-02 00:04')
 assert.equal(next(),null)
 assert.deepEqual(rpc(cliente,'lembretes','ler'),{available:true,enabled:false})
 hora('23:56')
 consentir(true)
 assert.equal(next(),null)
 console.log('OK | Virada do dia, expiração e exigência de novo aceite após reconfirmação do número')
}finally{docker(['rm','-fv',db])}
