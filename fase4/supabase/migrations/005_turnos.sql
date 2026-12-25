-- Minutos desde a meia-noite, intervalos em minutos e cancelamento em horas.
-- Só as duas funções públicas abaixo devem ser expostas pela API.
create table if not exists wv_interno.turnos (
    loja_id uuid not null,
    profissional_id uuid not null,
    dados jsonb not null,
    alterado_por uuid not null,
    alterado_em timestamptz not null default clock_timestamp(),
    primary key(loja_id,profissional_id),
    foreign key (loja_id,profissional_id) references public.profissionais(loja_id,id)
);
alter table wv_interno.turnos enable row level security;
revoke all on wv_interno.turnos from public,anon,authenticated;

create or replace function wv_interno.turno_atual(unidade uuid, profissional uuid)
returns jsonb language sql stable set search_path='' as $$
  select coalesce((select t.dados from wv_interno.turnos t
      where t.loja_id=unidade and t.profissional_id=profissional),
      '{"start":540,"end":1140,"step":10,"prep":5,"lead":0,"cancel":2}'::jsonb)
$$;

create or replace function wv_interno.ler_turno(unidade uuid, profissional uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not (wv_interno.equipe(unidade,profissional) or wv_interno.cliente(unidade))
     or not exists(select from public.profissionais where loja_id=unidade and id=profissional) then
    raise exception 'Perfil indisponível' using errcode='42501';
  end if;
  return wv_interno.turno_atual(unidade,profissional);
end $$;

create or replace function wv_interno.salvar_turno(unidade uuid, profissional uuid, dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  campos constant text[]:=array['start','end','step','prep','lead','cancel'];
  proprios constant text[]:=array['start','end','prep'];
begin
  if not wv_interno.equipe(unidade,profissional) then
    raise exception 'Perfil indisponível' using errcode='42501';
  end if;
  -- Coordena a primeira gravação e as reservas mesmo antes de existir uma regra.
  perform from public.profissionais where loja_id=unidade and id=profissional for update;
  if not found then raise exception 'Perfil indisponível' using errcode='42501'; end if;
  if jsonb_typeof(dados) is distinct from 'object' then
    raise exception 'Dados do turno inválidos' using errcode='23514';
  end if;
  if not (dados ?& campos) or dados-campos<>'{}'::jsonb or exists (
    select from jsonb_each(dados) where jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,5}$'
  ) then raise exception 'Dados do turno inválidos' using errcode='23514'; end if;
  if not wv_interno.equipe(unidade,null,true) and
      dados-proprios<>wv_interno.turno_atual(unidade,profissional)-proprios then
    raise exception 'Somente o dono altera regras gerais' using errcode='42501';
  end if;
  if (dados->>'end')::int>1439 or (dados->>'step')::int not between 1 and 120
     or (dados->>'prep')::int>120 or (dados->>'lead')::int>10080 or (dados->>'cancel')::int>168
     or (dados->>'end')::int-(dados->>'start')::int <
        (dados->>'prep')::int+coalesce((select max(duracao) from public.servicos where loja_id=unidade),1)
  then raise exception 'Confira os limites do turno' using errcode='23514'; end if;
  insert into wv_interno.turnos(loja_id,profissional_id,dados,alterado_por)
    values(unidade,profissional,dados,auth.uid())
    on conflict (loja_id,profissional_id) do update set
      dados=excluded.dados,alterado_por=excluded.alterado_por,alterado_em=excluded.alterado_em;
  return dados;
end $$;

create or replace function public.wv_turno(unidade uuid, profissional uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select wv_interno.ler_turno(unidade,profissional)
$$;
create or replace function public.wv_salvar_turno(unidade uuid, profissional uuid, dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select wv_interno.salvar_turno(unidade,profissional,dados)
$$;

revoke all on function wv_interno.turno_atual(uuid,uuid), wv_interno.ler_turno(uuid,uuid),
  wv_interno.salvar_turno(uuid,uuid,jsonb),public.wv_turno(uuid,uuid),public.wv_salvar_turno(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function wv_interno.ler_turno(uuid,uuid),wv_interno.salvar_turno(uuid,uuid,jsonb),
  public.wv_turno(uuid,uuid),public.wv_salvar_turno(uuid,uuid,jsonb) to authenticated;

-- O usuário de demonstração só existe no contêiner local. Na nuvem vale a hora real.
create or replace function wv_interno.agora_loja()
returns timestamp language sql stable set search_path='' as $$
  select case when session_user='wv_local' then
    (current_timestamp at time zone 'America/Sao_Paulo')::date+time '13:50'
    else current_timestamp at time zone 'America/Sao_Paulo' end
$$;
revoke all on function wv_interno.agora_loja() from public,anon,authenticated;

-- A mesma regra protege a escrita direta e as operações via função.
-- Uma mudança de status preserva o horário, os valores e o preparo da reserva.
create or replace function wv_interno.reservar() returns trigger
language plpgsql security definer set search_path='' as $$
declare
    turno jsonb;
    momento timestamp:=new.inicio at time zone 'America/Sao_Paulo';
    agora timestamp:=wv_interno.agora_loja();
    minuto int:=extract(hour from momento)::int*60+extract(minute from momento)::int;
begin
    if tg_op='UPDATE' and new.inicio=old.inicio then return new; end if;
    perform from public.profissionais where id=new.profissional_id and loja_id=new.loja_id for share;
    if not found then raise exception 'Profissional indisponível' using errcode='23503'; end if;
    turno:=wv_interno.turno_atual(new.loja_id,new.profissional_id);
    if tg_op='INSERT' then
        select preco,duracao into strict new.preco,new.duracao from public.servicos
           where loja_id=new.loja_id and id=new.servico_id;
    end if;
    new.preparo:=(turno->>'prep')::int;
    if momento<agora+make_interval(mins=>(turno->>'lead')::int) or momento::date>agora::date+60
       or extract(second from momento)<>0 or minuto<(turno->>'start')::int
       or (minuto-(turno->>'start')::int)%(turno->>'step')::int<>0
       or minuto+new.duracao+new.preparo>(turno->>'end')::int then
      raise exception 'Horário fora das regras do turno' using errcode='23514';
    end if;
    new.periodo:=tstzrange(new.inicio,new.inicio+make_interval(mins=>new.duracao+new.preparo),'[)');
    return new;
end $$;
revoke all on function wv_interno.reservar() from public,anon,authenticated;

-- Atualiza as operações publicadas nas versões anteriores.
create or replace function wv_interno.agendar(
    unidade uuid, profissional uuid, servico uuid, criar boolean, dados jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
    chave uuid := (dados->>'id')::uuid;
    pessoa uuid := (dados->>'client')::uuid;
    situacao text := dados->>'status';
    pago boolean := (dados->>'paid')::boolean;
    instante timestamptz := ((dados->>'date')::date + (dados->>'time')::time) at time zone 'America/Sao_Paulo';
    anterior public.reservas%rowtype;
    atual public.reservas%rowtype;
    antes timestamptz;
    depois timestamptz;
begin
    if profissional is null or not wv_interno.equipe(unidade,profissional) or
       not exists(select from public.profissionais where loja_id=unidade and id=profissional) then
        raise exception 'Perfil indisponível' using errcode='42501';
    end if;
    if pago is null or (pago and situacao<>'concluido') or
       (criar and situacao<>'agendado') or
       instante is null or criar is null then
        raise exception 'Dados da reserva inválidos' using errcode='23514';
    end if;
    select * into anterior from public.reservas where id=chave and loja_id=unidade
        and profissional_id=profissional for update;
    if criar then
        if not exists(select from public.clientes where id=pessoa and loja_id=unidade
             and (cadastrado_por=auth.uid() or wv_interno.equipe(unidade,null,true))) then
            raise exception 'Cadastro indisponível' using errcode='23503';
        end if;
        if anterior.id is not null then
            if anterior.cliente_id=pessoa and anterior.servico_id=servico and
               anterior.inicio=instante and anterior.status=situacao then return; end if;
            raise exception 'Pedido divergente' using errcode='23505';
        end if;
        insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
            values(chave,unidade,profissional,pessoa,servico,instante) returning * into atual;
    else
        if anterior.id is null or anterior.versao is distinct from (dados->>'version')::uuid or
           anterior.cliente_id is distinct from pessoa or anterior.servico_id is distinct from servico or
           (instante<>anterior.inicio and (anterior.status not in ('agendado','iniciado') or situacao<>'agendado')) then
            raise exception 'A reserva mudou' using errcode='40001';
        end if;
        select recebido_em into antes from public.recebimentos where reserva_id=chave for update;
        update public.reservas set inicio=instante,status=situacao,versao=gen_random_uuid()
            where id=chave returning * into atual;
    end if;
    if pago and antes is null then
        insert into public.recebimentos(reserva_id) values(chave) returning recebido_em into depois;
    elsif not pago and antes is not null then
        delete from public.recebimentos where reserva_id=chave;
    else
        depois:=antes;
    end if;
    insert into wv_interno.movimentos(reserva_id,autor,inicio_anterior,inicio_novo,recebido_antes,recebido_depois,versao)
        values(chave,auth.uid(),anterior.inicio,instante,antes,depois,atual.versao);
end $$;
revoke all on function wv_interno.agendar(uuid,uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function wv_interno.agendar(uuid,uuid,uuid,boolean,jsonb) to authenticated;

create or replace function wv_interno.pausas(
    unidade uuid, profissional uuid, acao text, dados jsonb
) returns json language plpgsql security definer set search_path='' as $$
declare
    chave uuid := (dados->>'id')::uuid;
    dia date := (dados->>'date')::date;
    inicio integer := (dados->>'start')::integer;
    fim integer := (dados->>'end')::integer;
    intervalo tstzrange;
    zona constant text := 'America/Sao_Paulo';
    agora timestamp := wv_interno.agora_loja();
    hoje date := agora::date;
    turno jsonb;
begin
    if profissional is null or not wv_interno.equipe(unidade,profissional) then
        raise exception 'Perfil indisponível' using errcode='42501';
    end if;
    if acao='bloquear' then
        perform from public.profissionais where id=profissional and loja_id=unidade for share;
        if not found then raise exception 'Profissional indisponível' using errcode='23503'; end if;
        turno:=wv_interno.turno_atual(unidade,profissional);
        if chave is null or dia is null or inicio is null or fim is null or
           dia not between hoje and hoje+60 or inicio>=fim or
           inicio<(turno->>'start')::int or fim>(turno->>'end')::int or
           dia+make_interval(mins=>inicio)<agora then
            raise exception 'Pausa fora do turno' using errcode='23514';
        end if;
        intervalo := tstzrange((dia+make_interval(mins=>inicio)) at time zone zona,
                              (dia+make_interval(mins=>fim)) at time zone zona,'[)');
        insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
        values(true,chave,unidade,profissional,intervalo) on conflict (pausa,id) do nothing;
        if not exists (select from wv_interno.ocupacoes where pausa and id=chave and loja_id=unidade
           and profissional_id=profissional and periodo=intervalo and removido_em is null) then
            raise exception 'Pausa já modificada' using errcode='40001';
        end if;
    elsif acao='desbloquear' then
        update wv_interno.ocupacoes set removido_por=auth.uid(),removido_em=clock_timestamp()
        where pausa and id=chave and loja_id=unidade and profissional_id=profissional and removido_em is null;
    elsif acao not in ('ler','disponibilidade') then
        raise exception 'Operação indisponível' using errcode='42501';
    end if;
    return (select json_build_object('blocks',coalesce(json_agg(json_strip_nulls(json_build_object(
        'id',case when acao<>'disponibilidade' then id end,
        'date',de::date,'start',extract(hour from de)*60+extract(minute from de),
        'end',extract(hour from ate)*60+extract(minute from ate)
    )) order by de),'[]'::json)) from (
        select id,lower(periodo) at time zone zona as de,upper(periodo) at time zone zona as ate
        from wv_interno.ocupacoes where pausa and removido_em is null
        and loja_id=unidade and profissional_id=profissional
        and (acao<>'disponibilidade' or lower(periodo)>=(hoje::timestamp at time zone zona))
    ) as blocos);
end $$;
revoke all on function wv_interno.pausas(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function wv_interno.pausas(uuid,uuid,text,jsonb) to authenticated;
