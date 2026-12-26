// Demonstração local. Não há porta TCP do PostgreSQL publicada.
import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {setTimeout as aguardar} from 'node:timers/promises'

const loja = '55555555-0000-4000-8000-000000000001'
const dono = '55555555-0000-4000-8000-000000000002'
const barbeiro = '55555555-0000-4000-8000-000000000003'
const catalogo = [
  ['Corte degradê',4500,40],['Corte clássico',3500,30],['Barba',3000,30],['Corte + barba',6500,60]
]
const servicoId=i=>'55555555-0000-4000-8000-00000000001'+i
const servicos=catalogo.map((_,i)=>"'"+servicoId(i)+"'::uuid").join(',')
const etiqueta = 'wv.local.fase5'
const arquivo = nome=>readFile(new URL('../fase4/'+nome,import.meta.url),'utf8')

function docker(args,entrada='') {
  return new Promise((resolve,reject)=>{
    const processo=execFile('docker',args,{timeout:30000,maxBuffer:4194304},(erro,saida)=>{
      if(erro) reject(erro)
      else resolve(saida.trim())
    })
    processo.stdin.on('error',reject)
    processo.stdin.end(entrada)
  })
}

export function banco(teste=false) {
  const nome=teste?'wv-teste-'+randomUUID():'wv-fase5-local'
  const sql=(texto,usuario='wv_local')=>docker(['exec','-i',nome,'psql','-XqAt','-U',usuario,'-d','postgres','-v','ON_ERROR_STOP=1'],texto)
  const admin=texto=>sql(texto,'postgres')
  async function iniciar(){
    const existente=await docker(['ps','-a','--filter','name=^/'+nome+'$','--format','{{.Names}}'])
    if(!existente) {
      await docker(['run','--pull=never','--network','none','--name',nome,'-d',
        '--label',etiqueta+'=1','-e','POSTGRES_PASSWORD='+randomUUID(),
        ...(teste?[]:['-v','wv-fase5-dados:/var/lib/postgresql/data']),
        'postgres:17-alpine','-c','listen_addresses=127.0.0.1'])
    } else {
      const marca=await docker(['inspect','--format','{{index .Config.Labels "wv.local.fase5"}}:{{.HostConfig.NetworkMode}}',nome])
      if(marca!=='1:none') throw Error('Nome do contêiner já ocupado.')
      await docker(['start',nome])
    }
    for(let i=0;i<100;i++){
      try{await docker(['exec',nome,'pg_isready','-h','127.0.0.1','-U','postgres']); break}
      catch{if(i===99)throw Error('PostgreSQL indisponível.');await aguardar(200)}
    }
    if(await admin("select to_regclass('public.lojas') is null;")==='t'){
      await admin(`begin;
        create role anon;
        create role authenticated;
        create role wv_local login noinherit;
        grant authenticated to wv_local;
        ${await arquivo('perfis-teste.sql')}
        ${await arquivo('supabase/migrations/001_wv.sql')}
        set local timezone='America/Sao_Paulo';
        insert into lojas(id,nome,aberta) values ('${loja}','WV • Demonstração',true);
        insert into profissionais(loja_id,usuario_id,nome,dono) values ('${loja}','${dono}','Dono de demonstração',true);
        insert into despesas(loja_id,descricao,categoria,valor,data) values
          ('${loja}','Creme de barbear','Produtos',8500,current_date),
          ('${loja}','Aluguel da loja','Aluguel',94000,date_trunc('month',current_date)::date);
        commit;`)
    }
    await admin(`begin;
      ${await arquivo('supabase/migrations/002_meta.sql')}
      ${await arquivo('supabase/migrations/003_agenda.sql')}
      ${await arquivo('supabase/migrations/004_pausas.sql')}
      ${await arquivo('supabase/migrations/005_turnos.sql')}
      ${await readFile(new URL('./nuvem/escala.sql',import.meta.url),'utf8')}
      insert into servicos(id,loja_id,nome,preco,duracao,preparo) values
        ${catalogo.map(([titulo,preco,min],i)=>`('${servicoId(i)}','${loja}','${titulo}',${preco},${min},5)`).join(',')}
        on conflict(id) do nothing;
      insert into profissionais(loja_id,usuario_id,nome,dono)
        values ('${loja}','${barbeiro}','Lucas',false)
        on conflict(loja_id,usuario_id) do update set nome='Lucas';
      commit;`)
    await consultar()
  }
  async function consultar(acao='ler',dados={}) {
    // O conteúdo enviado pelo navegador vira somente dados em JSON.
    const json=Buffer.from(JSON.stringify(dados)).toString('base64')
    const entrada="convert_from(decode('"+json+"','base64'),'UTF8')::jsonb"
    const operacoes={
      ler:'',
      loja:`update lojas set aberta=(${entrada}->>'open')::boolean where id='${loja}';`,
      meta:`insert into metas(loja_id,mes,valor)
        values ('${loja}',date_trunc('month',current_date)::date,(${entrada}->>'centavos')::integer)
        on conflict(loja_id,mes) do update set valor=excluded.valor;`,
      despesas:`insert into despesas(id,loja_id,descricao,categoria,valor,data)
        select (d->>'id')::uuid,'${loja}',d->>'item',d->>'category',(d->>'centavos')::integer,(d->>'date')::date
        from (select ${entrada} d) x on conflict(id) do nothing;`
    }
    // Limita a saída do psql por chamada. Só a primeira página executa a alteração.
    const limite=4096
    let estado,anterior
    do{
      if(anterior&&!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(anterior))throw Error('Identificador de despesa inválido.')
      const resultado=await sql(`begin;
        set local role authenticated;
        set local request.jwt.claim.sub='${dono}';
        set local timezone='America/Sao_Paulo';
        set local statement_timeout='4s';
        select pg_advisory_xact_lock(5001);
        ${anterior?'':operacoes[acao]}
        select json_build_object('open',aberta,
          'goal',coalesce((select valor/100.0 from metas where loja_id='${loja}'
            and mes=date_trunc('month',current_date)::date),12000),
          'expenses',(
            select coalesce(json_agg(json_build_object('id',id,'item',descricao,'category',categoria,
              'amount',valor/100.0,'date',data) order by id),'[]'::json)
            from (
              select id,descricao,categoria,valor,data from despesas
              where loja_id='${loja}' ${anterior?"and id>'"+anterior+"'::uuid":''}
              order by id limit ${limite+1}
            ) pagina
          )) from lojas where id='${loja}';
        commit;`)
      const pagina=JSON.parse(resultado)
      estado??={open:pagina.open,goal:pagina.goal,expenses:[]}
      estado.expenses.push(...pagina.expenses.slice(0,limite))
      anterior=pagina.expenses.length>limite?pagina.expenses[limite-1].id:null
    }while(anterior)
    estado.expenses.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
    return estado
  }
  async function clientes(perfil,novo,{after,id=novo?.id}={}){
    for(const chave of [after,id]){
      if(chave!==undefined&&(typeof chave!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(chave)))throw Error('Identificador inválido.')
    }
    if(!['Dono','Barbeiro'].includes(perfil))throw Error('Perfil inválido.')
    const usuario=perfil==='Dono'?dono:barbeiro
    const json=Buffer.from(JSON.stringify(novo??{})).toString('base64')
    const inserir=`select pg_advisory_xact_lock(5002);
      insert into clientes(id,loja_id,nome,email,telefone)
      select (d->>'id')::uuid,'${loja}',d->>'name',
        case when d->>'contact' like '%@%' then d->>'contact' end,
        case when d->>'contact' like '+55%' then d->>'contact' end
      from (select convert_from(decode('${json}','base64'),'UTF8')::jsonb d) x
      on conflict do nothing;`
    // A política do banco também permite consultar clientes atendidos.
    // Nesta lista do barbeiro, exibir somente os cadastros que ele criou.
    const resultado=await sql(`begin;
      set local role authenticated;
      set local request.jwt.claim.sub='${usuario}';
      set local statement_timeout='4s';
      ${novo?inserir:''}
      select json_build_object('clients', coalesce(json_agg(json_build_object(
        'id',id,'name',nome,'contact',coalesce(email,telefone)
      ) order by id),'[]'::json))
      from (select id,nome,email,telefone from clientes where loja_id='${loja}'
        ${perfil==='Barbeiro'?'and cadastrado_por=auth.uid()':''}
        ${after?"and id>'"+after+"'::uuid":''}
        ${id?"and id='"+id+"'::uuid":''}
        order by id limit 101) pagina;
      commit;`)
    const {clients}=JSON.parse(resultado)
    return clients.length>100?{clients:clients.slice(0,100),next:clients[99].id}:{clients}
  }
  const momento=" 'date',to_char(r.inicio,'YYYY-MM-DD'),'time',to_char(r.inicio,'HH24:MI'),'min',r.duracao,'prep',r.preparo "
  const lucas=`(select id from profissionais where loja_id='${loja}' and usuario_id='${barbeiro}')`
  async function historico(perfil){
    if(!['Dono','Barbeiro'].includes(perfil))throw Object.assign(Error('Perfil inválido.'),{status:403})
    const usuario=perfil==='Dono'?dono:barbeiro
    return JSON.parse(await sql(`begin;
      set local role authenticated;
      set local request.jwt.claim.sub='${usuario}';
      set local statement_timeout='4s';
      select public.wv_historico_turno('${loja}',${lucas});
      commit;`))
  }
  async function turno(perfil,dados){
    if(!['Dono','Barbeiro','Cliente'].includes(perfil)||(perfil==='Cliente'&&dados!==undefined))
      throw Object.assign(Error('Perfil inválido.'),{status:403})
    // Só a demonstração local usa o profissional para consultar a disponibilidade do cliente.
    const usuario=perfil==='Dono'?dono:barbeiro
    const json=Buffer.from(JSON.stringify(dados??{})).toString('base64')
    const operacao=dados===undefined
      ?`public.wv_turno('${loja}',${lucas})`
      :`public.wv_salvar_turno('${loja}',${lucas},convert_from(decode('${json}','base64'),'UTF8')::jsonb)`
    try{
      const saida=await sql(String.raw`\set VERBOSITY verbose
        begin;
        set local role authenticated;
        set local request.jwt.claim.sub='${usuario}';
        set local statement_timeout='4s';
        ${dados===undefined?'':'select pg_advisory_xact_lock(5003);'}
        select ${operacao};
        commit;`)
      return JSON.parse(saida)
    }catch(e){
      if(/ERROR:\s+42501:/.test(e.message))throw Object.assign(Error('Perfil inválido.'),{status:403})
      if(/ERROR:\s+23514:/.test(e.message))throw Object.assign(Error('Turno inválido.'),{status:400})
      throw e
    }
  }
  // Lotes menores que o limite de saída de cada processo SQL. Apenas o primeiro
  // lote pode gravar. As consultas seguintes usam a mesma identidade e loja.
  async function lotesAgenda(usuario,gravar='',vagas=false){
    const itens=[]
    let cursor=''
    const campos=vagas?'':`,'client',r.cliente_id,'name',c.nome,
      'service',array_position(array[${servicos}],r.servico_id)-1,
      'status',r.status,'paid',p.reserva_id is not null,'version',r.versao,
      'receivedDate',to_char(p.recebido_em,'YYYY-MM-DD'),'price',r.preco/100.0`
    do{
      const saida=await sql(String.raw`\set VERBOSITY verbose
        begin;
        set local role authenticated;
        set local request.jwt.claim.sub='${usuario}';
        set local timezone='America/Sao_Paulo';
        set local statement_timeout='4s';
        ${cursor?'':gravar}
        select coalesce(json_agg(json_build_object(
          ${momento},'id',r.id${campos}
        ) order by r.id),'[]'::json)
        from (
          select * from reservas
          where loja_id='${loja}' and profissional_id=${lucas}
          ${vagas?"and inicio>=current_date and status not in ('falta','cancelado')":''}
          ${cursor?"and id>'"+cursor+"'::uuid":''}
          order by id limit 500
        ) r
        ${vagas?'':'join clientes c on c.id=r.cliente_id and c.loja_id=r.loja_id left join recebimentos p on p.reserva_id=r.id'};
        commit;`)
      const pagina=JSON.parse(saida)
      itens.push(...pagina)
      if(pagina.length<500)break
      const ultimo=pagina.at(-1).id
      if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ultimo)||ultimo<=cursor)throw Error('Cursor de agenda inválido.')
      cursor=ultimo
    }while(true)
    return itens.sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.id.localeCompare(b.id))
  }
  async function ocupados(){
    const itens=await lotesAgenda(barbeiro,'',true)
    // O cursor interno nunca é entregue ao cliente.
    return {slots:itens.map(({date,time,min,prep})=>({date,time,min,prep}))}
  }
  async function pausas(perfil,acao='ler',dados={}){
    if(!['Dono','Barbeiro','Cliente'].includes(perfil)||!['ler','bloquear','desbloquear'].includes(acao)||
       (perfil==='Cliente'&&acao!=='ler'))throw Object.assign(Error('Perfil inválido.'),{status:403})
    const usuario=perfil==='Dono'?dono:barbeiro
    const json=Buffer.from(JSON.stringify(dados)).toString('base64')
    try{
      const saida=await sql(String.raw`\set VERBOSITY verbose
        begin;
        set local role authenticated;
        set local request.jwt.claim.sub='${usuario}';
        set local statement_timeout='4s';
        ${acao==='ler'?'':'select pg_advisory_xact_lock(5003);'}
        select wv_interno.pausas('${loja}',${lucas},'${perfil==='Cliente'?'disponibilidade':acao}',
          convert_from(decode('${json}','base64'),'UTF8')::jsonb);
        commit;`)
      return JSON.parse(saida)
    }catch(e){
      if(/ERROR:\s+(23P01|23505|40001|23514):/.test(e.message))
        throw Object.assign(Error('Conflito na agenda.'),{status:409})
      throw e
    }
  }
  async function agenda(perfil,acao,dados={}){
    if(!['Dono','Barbeiro'].includes(perfil))throw Object.assign(Error('Perfil inválido.'),{status:403})
    if(!['ler','criar','alterar'].includes(acao)||acao!=='ler'&&
       (!Number.isInteger(dados.service)||!catalogo[dados.service]))throw Object.assign(Error('Serviço inválido.'),{status:400})
    const usuario=perfil==='Dono'?dono:barbeiro
    const json=Buffer.from(JSON.stringify(dados)).toString('base64')
    const gravar=acao==='ler'?'':`select pg_advisory_xact_lock(5003);
      select wv_interno.agendar('${loja}',${lucas},'${servicoId(dados.service)}',${acao==='criar'},
        convert_from(decode('${json}','base64'),'UTF8')::jsonb);`
    try{
      return {bookings:await lotesAgenda(usuario,gravar)}
    }catch(e){
      if(/ERROR:\s+(23P01|2350[35]|40001|23514):/.test(e.message))
        throw Object.assign(Error('Horário, cadastro ou versão em conflito.'),{status:409})
      throw e
    }
  }
  async function encerrar(){
    if(teste)await docker(['rm','-fv',nome])
    else await docker(['stop',nome])
  }
  return {...(teste?{containerTeste:nome}:{}),iniciar,consultar,clientes,agenda,ocupados,pausas,turno,historico,encerrar,reiniciar:async()=>{await docker(['stop',nome]);await iniciar()}}
}
