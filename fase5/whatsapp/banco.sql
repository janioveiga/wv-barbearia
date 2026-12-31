-- Piloto exclusivo da equipe. Cadastrar um número só após confirmar a posse.
create table if not exists wv_interno.numeros_equipe(
 telefone text primary key check (telefone ~ '^55[1-9]{2}[0-9]{8,9}$'),
 loja_id uuid not null, profissional_id uuid not null unique,
 foreign key(loja_id,profissional_id) references public.profissionais(loja_id,id)
);
-- A nova autorização de um mesmo número não herda botões da anterior.
alter table wv_interno.numeros_equipe add column if not exists vinculo_id uuid not null default gen_random_uuid();
create table if not exists wv_interno.eventos_whatsapp(
 evento bytea primary key,
 profissional_id uuid not null,
 reserva_id uuid not null,
 versao uuid not null unique,
 estado_anterior text not null,
 desfazer boolean not null,
 registrado_em timestamptz not null default clock_timestamp()
);
alter table wv_interno.eventos_whatsapp add column if not exists comprovante bytea;
alter table wv_interno.numeros_equipe enable row level security;
alter table wv_interno.eventos_whatsapp enable row level security;
revoke all on wv_interno.numeros_equipe,wv_interno.eventos_whatsapp from public,anon,authenticated;

-- Um único pedido por vínculo. A revogação apaga também os botões.
create table if not exists wv_interno.botoes_whatsapp(
 profissional_id uuid primary key references wv_interno.numeros_equipe(profissional_id) on delete cascade,
 dia date not null,
 vence timestamptz not null,
 reserva_id uuid,
 versao uuid,
 desfazer boolean not null,
 opcoes jsonb not null
);
alter table wv_interno.botoes_whatsapp enable row level security;
revoke all on wv_interno.botoes_whatsapp from public,anon,authenticated,service_role;

-- Só referências. O destinatário e o resultado são conferidos de novo ao retirar.
create table if not exists wv_interno.respostas_whatsapp(
 chave uuid primary key default gen_random_uuid(),
 evento bytea not null unique references wv_interno.eventos_whatsapp(evento) on delete cascade,
 profissional_id uuid not null references wv_interno.numeros_equipe(profissional_id) on delete cascade,
 vinculo_id uuid not null,
 vence timestamptz not null,
 estado text not null default 'pendente' check(estado in ('pendente','incerta','aceita'))
);
create index if not exists respostas_vencimento on wv_interno.respostas_whatsapp(vence);
alter table wv_interno.respostas_whatsapp enable row level security;
revoke all on wv_interno.respostas_whatsapp from public,anon,authenticated,service_role;

create or replace function wv_interno.assistente(telefone text,acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 pessoa public.profissionais%rowtype;
 vinculo uuid;
 r public.reservas%rowtype;
 zona constant text:='America/Sao_Paulo';
 hoje date:=(now() at time zone zona)::date;
 dia date;
 desde date;
 ate date;
 novo text:=dados->>'status';
 retorno uuid;
 evento_id bytea;
 botoes wv_interno.botoes_whatsapp%rowtype;
 escolha jsonb;
 prova bytea;
 resposta jsonb;
 voltar uuid;
 antes timestamptz;
 depois timestamptz;
 com_fila boolean:=acao='confirmar_fila';
begin
 select p.* into pessoa from wv_interno.numeros_equipe n
 join public.profissionais p on p.id=n.profissional_id and p.loja_id=n.loja_id
 join auth.users u on u.id=p.usuario_id and u.email_confirmed_at is not null
 where n.telefone=$1 for share of p,n;
 if not found then return null; end if;
 select n.vinculo_id into strict vinculo from wv_interno.numeros_equipe n where n.telefone=$1;
 -- O resumo pessoal nunca devolve nomes, identificadores ou a agenda ao processo de mensagens.
 if acao='metricas' then
  if jsonb_typeof(dados) is distinct from 'object' or dados-array['inicio','fim']<>'{}'::jsonb
   or coalesce(dados->>'inicio','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   or coalesce(dados->>'fim','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then return '{"invalido":true}'; end if;
  begin
   desde:=(dados->>'inicio')::date;
   ate:=(dados->>'fim')::date;
  exception when datetime_field_overflow or invalid_datetime_format then return '{"invalido":true}';
  end;
  if ate>hoje or ate-desde not between 0 and 30 then return '{"invalido":true}'; end if;
  return (select jsonb_build_object(
    'atendimentos',count(*) filter(where b.status='concluido'),
    'faltas',count(*) filter(where b.status='falta'),
    'cancelamentos',count(*) filter(where b.status='cancelado'),
    'faturamento',coalesce(sum(b.preco) filter(where b.status='concluido'),0),
    'recebido',coalesce(sum(b.preco) filter(where b.status='concluido' and pg.reserva_id is not null),0))
   from public.reservas b left join public.recebimentos pg on pg.reserva_id=b.id
   where b.loja_id=pessoa.loja_id and b.profissional_id=pessoa.id
    and b.inicio>=desde::timestamp at time zone zona and b.inicio<(ate+1)::timestamp at time zone zona);
 end if;
 if acao='agenda' then
  dia:=(dados->>'date')::date;
  if dia is null or dia not between hoje-1 and hoje then return null; end if;
  return (select jsonb_build_object('profissional',pessoa.id,'vinculo',vinculo,'bookings',coalesce(jsonb_agg(jsonb_build_object(
   'id',b.id,'version',b.versao,'name',c.nome,'date',dia,'time',to_char(b.inicio at time zone zona,'HH24:MI'),
   'status',b.status,'price',b.preco/100.0,'paid',pg.reserva_id is not null) order by b.inicio),'[]'::jsonb))
   from public.reservas b join public.clientes c on c.id=b.cliente_id and c.loja_id=b.loja_id
   left join public.recebimentos pg on pg.reserva_id=b.id
   where b.loja_id=pessoa.loja_id and b.profissional_id=pessoa.id and b.inicio>=dia::timestamp at time zone zona
    and b.inicio<(dia+1)::timestamp at time zone zona);
 end if;
 if dados->>'vinculo' is distinct from vinculo::text then return null;end if;
 if acao='alterar' then return null; end if;
 if acao in ('oferecer','confirmar','confirmar_fila','cancelar') then
  -- A validade independe do relógio do telefone. Não armazenar mensagem, contato ou título.
  delete from wv_interno.botoes_whatsapp where profissional_id=pessoa.id
   and (vence<=clock_timestamp() or botoes_whatsapp.dia<>hoje);
  if acao='cancelar' then
   delete from wv_interno.botoes_whatsapp where profissional_id=pessoa.id;
   return to_jsonb(found);
  elsif acao='oferecer' then
   if dados->>'date' is distinct from hoje::text or jsonb_typeof(dados->'botoes') is distinct from 'array'
    or jsonb_array_length(dados->'botoes') not between 1 and 3
    or exists(select from jsonb_array_elements(dados->'botoes') x where x->>'id' is null
      or x->>'status' not in ('cadastrar','falta','concluido','iniciado','agendado'))
   then return null; end if;
   if dados->>'id' is not null and not exists(select from public.reservas b
     where b.id=(dados->>'id')::uuid and b.versao=(dados->>'version')::uuid
     and b.profissional_id=pessoa.id and b.loja_id=pessoa.loja_id and (b.inicio at time zone zona)::date=hoje)
   then return null; end if;
   insert into wv_interno.botoes_whatsapp as pend(profissional_id,dia,vence,reserva_id,versao,desfazer,opcoes)
    values(pessoa.id,hoje,clock_timestamp()+interval '5 minutes',(dados->>'id')::uuid,
      (dados->>'version')::uuid,coalesce((dados->>'undo')::boolean,false),
      (select jsonb_agg(jsonb_build_object('id',(x->>'id')::uuid,'status',x->>'status','paid',(x->>'paid')::boolean))
       from jsonb_array_elements(dados->'botoes') x))
    on conflict(profissional_id) do update set dia=excluded.dia,vence=excluded.vence,reserva_id=excluded.reserva_id,
     versao=excluded.versao,desfazer=excluded.desfazer,opcoes=excluded.opcoes;
   return 'true'::jsonb;
  end if;
  -- A confirmação, a reserva, o pagamento e o novo botão são uma única transação.
  if coalesce(length(dados->>'eventId'),0) not between 1 and 512
    or dados-array['eventId','vinculo','botao']<>'{}'::jsonb or dados->>'botao' is null then return null; end if;
  evento_id:=sha256(convert_to(dados->>'eventId','UTF8'));
  prova:=sha256(convert_to(jsonb_build_array(vinculo,dados->>'botao')::text,'UTF8'));
  -- Se a resposta se perdeu, recuperar apenas o resultado ainda atual, sem renovar prazos.
  select jsonb_build_object('status',b.status,'paid',pg.reserva_id is not null,'undo',e.desfazer,
    'desfazer',case when not e.desfazer then pend.opcoes->0->>'id' end) into resposta
   from wv_interno.eventos_whatsapp e join public.reservas b on b.id=e.reserva_id and b.versao=e.versao
   left join public.recebimentos pg on pg.reserva_id=b.id
   left join wv_interno.botoes_whatsapp pend on pend.profissional_id=e.profissional_id
    and pend.versao=e.versao and pend.desfazer and pend.vence>clock_timestamp() and pend.dia=hoje
   where e.evento=evento_id and e.comprovante=prova and e.profissional_id=pessoa.id
    and b.loja_id=pessoa.loja_id and b.profissional_id=pessoa.id
    and e.registrado_em>=clock_timestamp()-interval '5 minutes';
  if found then
   if com_fila and exists(select from wv_interno.respostas_whatsapp q where q.evento=evento_id and q.vinculo_id=vinculo)
    then return '{"enfileirado":true}'; end if;
   return resposta;
  end if;
  delete from wv_interno.botoes_whatsapp where profissional_id=pessoa.id and botoes_whatsapp.dia=hoje and vence>clock_timestamp()
   and opcoes @> jsonb_build_array(jsonb_build_object('id',dados->>'botao')) returning * into botoes;
  if not found then return null; end if;
  select x into strict escolha from jsonb_array_elements(botoes.opcoes) x where x->>'id'=dados->>'botao';
  novo:=escolha->>'status';
  if novo is null then return '{"cancelado":true}'; end if;
  if botoes.reserva_id is null then return '{"cadastro":true}'; end if;
  dados:=jsonb_build_object('id',botoes.reserva_id,'version',botoes.versao,'undo',botoes.desfazer,
   'paid',escolha->'paid','eventId',dados->>'eventId','profissional',pessoa.id);
  acao:='alterar';
 end if;
 if acao='cadastrar' then
  if dados->>'profissional' is distinct from pessoa.id::text or coalesce(length(dados->>'name'),0) not between 1 and 50
   or dados->>'name' ~ '[[:cntrl:]]' or coalesce(length(dados->>'contact'),0) not between 1 and 254
  then return null; end if;
  insert into public.clientes(id,loja_id,nome,email,telefone,cadastrado_por)
  values((dados->>'id')::uuid,pessoa.loja_id,btrim(dados->>'name'),
     case when strpos(dados->>'contact','@')>0 then dados->>'contact' end,
     case when dados->>'contact' ~ '^[+]55[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$' then dados->>'contact' end,
     pessoa.usuario_id) on conflict do nothing;
  return jsonb_build_object('created',found);
 end if;
 if acao is distinct from 'alterar' or dados->>'profissional' is distinct from pessoa.id::text
  or jsonb_typeof(dados->'undo') is distinct from 'boolean' or jsonb_typeof(dados->'paid') is distinct from 'boolean'
  or coalesce(length(dados->>'eventId'),0) not between 1 and 512 or novo is null then return null; end if;
 select * into r from public.reservas where id=(dados->>'id')::uuid and loja_id=pessoa.loja_id
  and profissional_id=pessoa.id and inicio<=now() and (inicio at time zone zona)::date=hoje for update;
 if not found or r.versao is distinct from (dados->>'version')::uuid then return '{"conflict":true}'; end if;
 if (dados->>'undo')::boolean then
   if (dados->>'paid')::boolean or not exists(select from wv_interno.eventos_whatsapp e
    where e.reserva_id=r.id and e.profissional_id=pessoa.id and e.versao=r.versao and not e.desfazer
      and e.estado_anterior=novo and e.registrado_em>=clock_timestamp()-interval '5 minutes')
   then return '{"conflict":true}'; end if;
 elsif r.status not in ('agendado','iniciado') or novo not in ('falta','concluido')
  or (novo='falta' and (dados->>'paid')::boolean) or exists(select from public.recebimentos where reserva_id=r.id)
 then return '{"conflict":true}'; end if;
 -- Somente o estado e o recebimento da reserva já bloqueada e validada acima.
 -- O autor do movimento vem do vínculo. Não criar sessão de usuário para o serviço.
 select recebido_em into antes from public.recebimentos where reserva_id=r.id for update;
 update public.reservas set status=novo,versao=gen_random_uuid()
  where id=r.id and loja_id=pessoa.loja_id and profissional_id=pessoa.id and versao=r.versao
  returning versao into strict retorno;
 if (dados->>'paid')::boolean then
  insert into public.recebimentos(reserva_id) values(r.id) returning recebido_em into depois;
 elsif antes is not null then
  delete from public.recebimentos where reserva_id=r.id;
 end if;
 insert into wv_interno.movimentos(reserva_id,autor,inicio_anterior,inicio_novo,recebido_antes,recebido_depois,versao)
 values(r.id,pessoa.usuario_id,r.inicio,r.inicio,antes,depois,retorno);
 insert into wv_interno.eventos_whatsapp(evento,profissional_id,reserva_id,versao,estado_anterior,desfazer,comprovante)
 values(evento_id,pessoa.id,r.id,retorno,r.status,botoes.desfazer,prova);
 if not botoes.desfazer then
  voltar:=gen_random_uuid();
  insert into wv_interno.botoes_whatsapp(profissional_id,dia,vence,reserva_id,versao,desfazer,opcoes)
   values(pessoa.id,hoje,clock_timestamp()+interval '5 minutes',r.id,retorno,true,
    jsonb_build_array(jsonb_build_object('id',voltar,'status',r.status,'paid',false)));
 end if;
 if com_fila then
  insert into wv_interno.respostas_whatsapp(evento,profissional_id,vinculo_id,vence)
   values(evento_id,pessoa.id,vinculo,clock_timestamp()+interval '5 minutes');
  return '{"enfileirado":true}';
 end if;
 return jsonb_build_object('status',novo,'paid',dados->'paid','undo',botoes.desfazer,'desfazer',voltar);
exception when unique_violation or exclusion_violation or serialization_failure then
 return '{"conflict":true}';
end $$;

create or replace function public.wv_whatsapp(telefone text,acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.assistente(telefone,acao,dados)
$$;
revoke all on function public.wv_whatsapp(text,text,jsonb),wv_interno.assistente(text,text,jsonb) from public,anon,authenticated;
grant usage on schema wv_interno to service_role;
grant execute on function public.wv_whatsapp(text,text,jsonb),wv_interno.assistente(text,text,jsonb) to service_role;

-- Uma resposta já retirada nunca é reenviada automaticamente em caso de dúvida.
create or replace function public.wv_respostas(chave uuid) returns jsonb
language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 item jsonb;
begin
 if $1 is not null then
  update wv_interno.respostas_whatsapp q set estado='aceita' where q.chave=$1 and q.estado='incerta';
  return to_jsonb(found);
 end if;
 delete from wv_interno.respostas_whatsapp q where q.vence<=clock_timestamp();
 select jsonb_build_object('chave',q.chave,'telefone',n.telefone,'status',b.status,
  'paid',pg.reserva_id is not null,'undo',e.desfazer,
  'desfazer',case when not e.desfazer then pend.opcoes->0->>'id' end) into item
 from wv_interno.respostas_whatsapp q
 join wv_interno.eventos_whatsapp e on e.evento=q.evento and e.profissional_id=q.profissional_id
 join wv_interno.numeros_equipe n on n.profissional_id=q.profissional_id and n.vinculo_id=q.vinculo_id
 join public.profissionais p on p.id=n.profissional_id and p.loja_id=n.loja_id
 join auth.users u on u.id=p.usuario_id and u.email_confirmed_at is not null
 join public.reservas b on b.id=e.reserva_id and b.versao=e.versao and b.loja_id=n.loja_id and b.profissional_id=p.id
 left join public.recebimentos pg on pg.reserva_id=b.id
 left join wv_interno.botoes_whatsapp pend on pend.profissional_id=p.id and pend.versao=b.versao
  and pend.desfazer and pend.dia=current_date and pend.vence>clock_timestamp()
 where q.estado='pendente' and q.vence>clock_timestamp() and b.inicio::date=current_date
 order by q.vence,q.chave limit 1 for update of q skip locked;
 if not found then return null; end if;
 update wv_interno.respostas_whatsapp q set estado='incerta' where q.chave=(item->>'chave')::uuid;
 return item;
end $$;
revoke all on function public.wv_respostas(uuid) from public,anon,authenticated;
grant execute on function public.wv_respostas(uuid) to service_role;
