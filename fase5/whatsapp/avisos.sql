-- Após o piloto, autoatendimento.sql, profissionais.sql e whatsapp/banco.sql.
-- Nada é enviado pelo SQL. Sem teto mensal explícito, não há liberação de avisos.
create table if not exists wv_interno.limites_avisos(
 loja_id uuid primary key references public.lojas(id),
 mensal integer not null default 0 check (mensal>=0)
);
-- O teto do dono só restringe a cota administrativa. Zero mantém os envios bloqueados.
alter table wv_interno.limites_avisos
 add column if not exists teto_centavos integer not null default 0 check(teto_centavos between 0 and 5000),
 add column if not exists tarifa_centavos integer not null default 0 check(tarifa_centavos between 0 and 5000);
create table if not exists wv_interno.preferencias_avisos(
 profissional_id uuid primary key references public.profissionais(id),
 opcoes jsonb not null,
 alterado_em timestamptz not null
);
create table if not exists wv_interno.aceites_lembretes(
 cliente_id uuid primary key references public.clientes(id) on delete cascade,
 usuario_id uuid not null,
 confirmado_em timestamptz not null,
 aceito_em timestamptz not null
);
-- Uma mudança substitui a anterior se não houve envio entre elas.
create table if not exists wv_interno.mudancas_dia(
 reserva_id uuid primary key references public.reservas(id) on delete cascade,
 versao uuid not null, tipo text not null, horario timestamptz not null, alterado_em timestamptz not null
);
create table if not exists wv_interno.envios_avisos(
 id uuid primary key default gen_random_uuid(),
 loja_id uuid not null references public.lojas(id),
 chave text not null, reservado_em timestamptz not null,
 aceito boolean, unique(loja_id,chave)
);
-- Não presumir custo zero para reservas antigas sem tarifa conhecida.
alter table wv_interno.envios_avisos
 add column if not exists entrega text check(entrega in ('sent','failed','delivered','read')),
 add column if not exists custo_centavos integer check(custo_centavos between 1 and 5000);
create index if not exists envios_avisos_mes on wv_interno.envios_avisos(loja_id,reservado_em);
create index if not exists mudancas_dia_hora on wv_interno.mudancas_dia(alterado_em);
alter table wv_interno.limites_avisos enable row level security;
alter table wv_interno.preferencias_avisos enable row level security;
alter table wv_interno.aceites_lembretes enable row level security;
alter table wv_interno.mudancas_dia enable row level security;
alter table wv_interno.envios_avisos enable row level security;
revoke all on wv_interno.limites_avisos,wv_interno.preferencias_avisos,wv_interno.aceites_lembretes,
 wv_interno.mudancas_dia,wv_interno.envios_avisos from public,anon,authenticated;

create or replace function wv_interno.agora_aviso() returns timestamptz
language sql stable set search_path='' as $$ select now() $$;
revoke all on function wv_interno.agora_aviso() from public,anon,authenticated;

-- O orçamento é uma reserva conservadora por tentativa, não a fatura da Meta.
-- A consulta do dono e a fila usam o mesmo mês civil e a mesma regra de bloqueio.
create or replace function wv_interno.orcamento_avisos(unidade uuid,agora timestamptz)
returns jsonb language sql stable set search_path='' set timezone='America/Sao_Paulo' as $$
 with consumo as (
  select count(*) filter(where entrega in ('delivered','read')) as entregues,
   count(*) filter(where entrega='failed') as falhas,
   count(*) as quantidade,coalesce(sum(custo_centavos),0) as usado,
   count(custo_centavos)<>count(*) as incompleto
  from wv_interno.envios_avisos where loja_id=unidade and reservado_em>=date_trunc('month',agora)
   and reservado_em<date_trunc('month',agora)+interval '1 month'
 )
 select jsonb_build_object('tetoCentavos',coalesce(teto_centavos,0),'tarifaCentavos',coalesce(tarifa_centavos,0),
   'entregues',entregues,'falhas',falhas,'usadoCentavos',usado,'quantidade',quantidade,'limiteMensal',coalesce(mensal,0),'incompleto',incompleto,
   'restantes',case when not incompleto and tarifa_centavos>0
      then greatest(0,least(mensal-quantidade,(teto_centavos-usado)/tarifa_centavos)) else 0 end)
 from consumo left join wv_interno.limites_avisos on loja_id=unidade
$$;
revoke all on function wv_interno.orcamento_avisos(uuid,timestamptz) from public,anon,authenticated,service_role;

create or replace function wv_interno.avisos(acao text,dados jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 pessoa uuid:=(wv_interno.meu_perfil()->>'profissional')::uuid;
 unidade uuid;
 custos constant text[]:=array['tetoCentavos','tarifaCentavos'];
 campos constant text[]:=array['reminder','summary','alerts','minutes','morning'];
begin
 if pessoa is null then raise insufficient_privilege; end if;
 if jsonb_typeof(dados) is distinct from 'object' then raise check_violation; end if;
 if acao in ('orcamento','definir_orcamento') then
  if auth.jwt()->>'aal' is distinct from 'aal2' then raise insufficient_privilege;end if;
  select loja_id into unidade from public.profissionais where id=pessoa and usuario_id=auth.uid() and dono for share;
  if not found then raise insufficient_privilege;end if;
  if acao='definir_orcamento' then
   if not (dados ?& custos) or dados-custos<>'{}'::jsonb or exists(
     select from jsonb_each(dados) where value::text !~ '^[0-9]{1,4}$' or jsonb_typeof(value)<>'number')
   then raise check_violation;end if;
   insert into wv_interno.limites_avisos(loja_id,teto_centavos,tarifa_centavos)
    values(unidade,(dados->>'tetoCentavos')::int,(dados->>'tarifaCentavos')::int)
    on conflict(loja_id) do update set teto_centavos=excluded.teto_centavos,tarifa_centavos=excluded.tarifa_centavos;
  elsif dados<>'{}'::jsonb then raise check_violation;
  end if;
  return wv_interno.orcamento_avisos(unidade,wv_interno.agora_aviso());
 end if;
 if acao='salvar' then
  if not (dados ?& campos) or dados-campos<>'{}'::jsonb
    or exists(select from jsonb_each(dados) where case when key in ('minutes','morning')
       then value::text !~ '^[0-9]{1,4}$' else jsonb_typeof(value)<>'boolean' end)
  then raise check_violation; end if;
  if (dados->>'minutes')::int not between 1 and 120 or (dados->>'morning')::int not between 0 and 1439
  then raise check_violation; end if;
  perform from public.profissionais where id=pessoa and usuario_id=auth.uid() for share;
  if not found then raise insufficient_privilege; end if;
  insert into wv_interno.preferencias_avisos values (pessoa,dados,wv_interno.agora_aviso())
   on conflict(profissional_id) do update set opcoes=excluded.opcoes,alterado_em=excluded.alterado_em;
 elsif acao is distinct from 'ler' or dados<>'{}'::jsonb then raise check_violation;
 end if;
 return coalesce((select opcoes from wv_interno.preferencias_avisos where profissional_id=pessoa),
  '{"reminder":false,"summary":false,"alerts":false,"minutes":15,"morning":480}'::jsonb);
end $$;

create or replace function wv_interno.lembretes(acao text,dados jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 pessoa uuid:=(wv_interno.perfil_cliente()->>'cliente')::uuid;
 confirmado timestamptz;
begin
 if pessoa is null then raise insufficient_privilege; end if;
 if jsonb_typeof(dados) is distinct from 'object' then raise check_violation; end if;
 select u.phone_confirmed_at into confirmado from public.clientes c join auth.users u on u.id=c.usuario_id
  where c.id=pessoa and c.usuario_id=auth.uid() and c.telefone='+'||ltrim(u.phone,'+') for share of c,u;
 if acao='salvar' then
  if dados-'enabled'<>'{}'::jsonb or jsonb_typeof(dados->'enabled') is distinct from 'boolean' then raise check_violation; end if;
  if (dados->>'enabled')::boolean then
   if confirmado is null then raise check_violation; end if;
   insert into wv_interno.aceites_lembretes values(pessoa,auth.uid(),confirmado,wv_interno.agora_aviso())
    on conflict(cliente_id) do update set usuario_id=excluded.usuario_id,confirmado_em=excluded.confirmado_em,aceito_em=excluded.aceito_em;
  else
   delete from wv_interno.aceites_lembretes where cliente_id=pessoa;
  end if;
 elsif acao is distinct from 'ler' or dados<>'{}'::jsonb then raise check_violation;
 end if;
 return jsonb_build_object('available',confirmado is not null,'enabled',exists(
  select from wv_interno.aceites_lembretes where cliente_id=pessoa and usuario_id=auth.uid() and confirmado_em=confirmado));
end $$;

create or replace function public.wv_lembretes(acao text,dados jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select wv_interno.lembretes(acao,dados) $$;
create or replace function public.wv_avisos(acao text,dados jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select wv_interno.avisos(acao,dados) $$;
revoke all on function public.wv_lembretes(text,jsonb),public.wv_avisos(text,jsonb),
 wv_interno.lembretes(text,jsonb),wv_interno.avisos(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_lembretes(text,jsonb),public.wv_avisos(text,jsonb),
 wv_interno.lembretes(text,jsonb),wv_interno.avisos(text,jsonb) to authenticated;

-- O consentimento não acompanha uma troca de telefone ou de titular.
create or replace function wv_interno.limpar_avisos() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='clientes' then
  delete from wv_interno.aceites_lembretes where cliente_id=old.id;
 elsif tg_table_name='profissionais' then
  delete from wv_interno.numeros_equipe where profissional_id=old.id;
  delete from wv_interno.preferencias_avisos where profissional_id=old.id;
 else
  delete from wv_interno.preferencias_avisos where profissional_id=old.profissional_id;
 end if;
 return null;
end $$;
revoke all on function wv_interno.limpar_avisos() from public,anon,authenticated;
create or replace trigger limpar_aceite after update of telefone,usuario_id on public.clientes
 for each row when (old.telefone is distinct from new.telefone or old.usuario_id is distinct from new.usuario_id)
 execute function wv_interno.limpar_avisos();
create or replace trigger limpar_profissional after update of usuario_id on public.profissionais
 for each row when (old.usuario_id is distinct from new.usuario_id) execute function wv_interno.limpar_avisos();
create or replace trigger limpar_numero after update or delete on wv_interno.numeros_equipe
 for each row execute function wv_interno.limpar_avisos();

create or replace function wv_interno.mudanca_dia() returns trigger
language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 agora timestamptz:=wv_interno.agora_aviso();
 tipo text;
 horario timestamptz:=new.inicio;
begin
 if not exists(select from wv_interno.preferencias_avisos p join wv_interno.numeros_equipe n using(profissional_id)
   where p.profissional_id=new.profissional_id and (opcoes->>'alerts')::boolean) then return null; end if;
 if tg_op='INSERT' then
   if new.status='agendado' then tipo:='nova'; end if;
 elsif old.inicio::date=agora::date and (new.status='cancelado' or new.inicio::date<>agora::date) then
   tipo:='cancelada'; horario:=old.inicio;
 elsif new.status='agendado' and (old.inicio<>new.inicio or old.status='cancelado') then
   tipo:='remarcada';
 end if;
 if tipo is not null and horario::date=agora::date then
   insert into wv_interno.mudancas_dia values(new.id,new.versao,tipo,horario,agora)
    on conflict(reserva_id) do update set versao=excluded.versao,tipo=excluded.tipo,horario=excluded.horario,alterado_em=excluded.alterado_em;
 end if;
 return null;
end $$;
revoke all on function wv_interno.mudanca_dia() from public,anon,authenticated;
create or replace trigger mudanca_aviso after insert or update of inicio,status on public.reservas
 for each row execute function wv_interno.mudanca_dia();

-- Recalcula os candidatos a cada tentativa. Não guarda contatos nem nomes na fila.
-- O bloqueio curto na configuração da loja serializa o consumo da cota entre processos.
create or replace function wv_interno.proximo_aviso() returns jsonb
language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 agora timestamptz:=wv_interno.agora_aviso();
 dia date:=agora::date;
 limite record;
 aviso record;
 codigo uuid;
begin
 for limite in select * from wv_interno.limites_avisos where mensal>0
    order by loja_id for update skip locked loop
  if (wv_interno.orcamento_avisos(limite.loja_id,agora)->>'restantes')::bigint=0 then continue; end if;
  with equipe as materialized (
    select n.profissional_id,n.telefone,p.opcoes,p.alterado_em
    from wv_interno.numeros_equipe n join wv_interno.preferencias_avisos p using(profissional_id)
    join public.profissionais b on b.id=n.profissional_id and b.loja_id=n.loja_id
    join auth.users u on u.id=b.usuario_id and u.email_confirmed_at is not null
    where n.loja_id=limite.loja_id
  ), agendadas as materialized (
    select r.id,r.cliente_id,r.profissional_id,r.inicio
    from public.reservas r join public.profissionais b on b.id=r.profissional_id and b.usuario_id is not null
    -- Um lembrete pode vencer no dia anterior à reserva. O resumo permanece no dia civil.
    where r.loja_id=limite.loja_id and r.inicio>=dia and r.inicio<=(dia+1)+interval '120 minutes'
     and r.status='agendado'
  ), opcoes as (
    select 'cliente' tipo,ltrim(c.telefone,'+') telefone,r.inicio horario,
      r.inicio-interval '15 minutes' previsto,'c/'||r.id||'/'||r.inicio chave,
      null::bigint total,null::text mudanca
    from agendadas r join public.clientes c on c.id=r.cliente_id and c.loja_id=limite.loja_id
    join wv_interno.aceites_lembretes a on a.cliente_id=c.id and a.usuario_id=c.usuario_id
    join auth.users u on u.id=c.usuario_id and u.email_confirmed_at is not null
      and u.phone_confirmed_at=a.confirmado_em and c.telefone='+'||ltrim(u.phone,'+')
    where r.inicio>agora
    union all
    select 'barbeiro',e.telefone,r.inicio,r.inicio-make_interval(mins=>(e.opcoes->>'minutes')::int),
      'b/'||r.id||'/'||r.inicio,null,null
    from agendadas r join equipe e using(profissional_id)
    where (e.opcoes->>'reminder')::boolean and r.inicio>agora
    union all
    select 'resumo',e.telefone,min(r.inicio),dia+make_interval(mins=>(e.opcoes->>'morning')::int),
      's/'||e.profissional_id||'/'||dia,count(*),null
    from equipe e join agendadas r using(profissional_id)
    where (e.opcoes->>'summary')::boolean and r.inicio<(dia+1)
    group by e.telefone,e.profissional_id,e.opcoes
    union all
    select 'alteracao',e.telefone,m.horario,m.alterado_em,'a/'||m.versao,null,m.tipo
    from wv_interno.mudancas_dia m join public.reservas r on r.id=m.reserva_id and r.versao=m.versao
    join equipe e on e.profissional_id=r.profissional_id
    where (e.opcoes->>'alerts')::boolean and m.horario::date=dia and m.alterado_em>=e.alterado_em
      and m.alterado_em>agora-interval '5 minutes'
  )
  select * into aviso from opcoes o where o.previsto<=agora and o.previsto>agora-interval '5 minutes'
    and not exists (select from wv_interno.envios_avisos a where a.loja_id=limite.loja_id and a.chave=o.chave)
   order by previsto,chave limit 1;
  if not found then continue; end if;
  insert into wv_interno.envios_avisos(loja_id,chave,reservado_em,custo_centavos)
   values(limite.loja_id,aviso.chave,agora,limite.tarifa_centavos)
   on conflict do nothing returning id into codigo;
  if found then
   return jsonb_build_object('id',codigo,'custoCentavos',limite.tarifa_centavos,'phone',aviso.telefone,'type',aviso.tipo,'date',aviso.horario::date,
    'time',to_char(aviso.horario,'HH24:MI'),'count',aviso.total,'change',aviso.mudanca);
  end if;
 end loop;
 return null;
end $$;

-- Até uma resposta ambígua da Meta pode consumir saldo. Falhas não liberam nova tentativa automática.
create or replace function wv_interno.resultado_aviso(id uuid,ok boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update wv_interno.envios_avisos e set aceito=$2 where e.id=$1 and e.aceito is null and $2 is not null;
 return found;
end $$;
create or replace function public.wv_proximo_aviso() returns jsonb
language sql security invoker set search_path='' as $$ select wv_interno.proximo_aviso() $$;
create or replace function public.wv_resultado_aviso(id uuid,ok boolean) returns boolean
language sql security invoker set search_path='' as $$ select wv_interno.resultado_aviso(id,ok) $$;
revoke all on function public.wv_proximo_aviso(),public.wv_resultado_aviso(uuid,boolean),
 wv_interno.proximo_aviso(),wv_interno.resultado_aviso(uuid,boolean) from public,anon,authenticated;
grant execute on function public.wv_proximo_aviso(),public.wv_resultado_aviso(uuid,boolean),
 wv_interno.proximo_aviso(),wv_interno.resultado_aviso(uuid,boolean) to service_role;

-- As confirmações podem chegar repetidas e fora de ordem. Não alteram o custo reservado.
create or replace function wv_interno.entrega_aviso(id uuid,estado text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 ordem constant text[]:=array['sent','failed','delivered','read'];
begin
 update wv_interno.envios_avisos e set entrega=$2 where e.id=$1
   and array_position(ordem,$2)>coalesce(array_position(ordem,e.entrega),0);
 return found;
end $$;
create or replace function public.wv_entrega_aviso(id uuid,estado text) returns boolean
language sql security invoker set search_path='' as $$ select wv_interno.entrega_aviso(id,estado) $$;
revoke all on function public.wv_entrega_aviso(uuid,text),wv_interno.entrega_aviso(uuid,text) from public,anon,authenticated;
grant execute on function public.wv_entrega_aviso(uuid,text),wv_interno.entrega_aviso(uuid,text) to service_role;
notify pgrst,'reload schema';
