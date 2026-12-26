-- Extensão do piloto sobre a migração 005. Não altera turnos já gravados.
-- Índice 0 = domingo. NULL SQL na consulta significa folga.
create or replace function wv_interno.turno_dia(unidade uuid, profissional uuid, dia date)
returns jsonb language sql stable strict set search_path='' as $$
  select case when not t ? 'week' then t
              when t->'week'->(extract(dow from dia)::int) <> 'null'::jsonb
              then (t-'week') || (t->'week'->(extract(dow from dia)::int)) end
  from (select wv_interno.turno_atual(unidade,profissional) as t) as escala
$$;

-- Também valida o horário padrão usado ao desativar a escala.
create or replace function wv_interno.menor_turno(t jsonb)
returns integer language sql immutable strict set search_path='' as $$
 select least((t->>'end')::int-(t->>'start')::int,
              (select min((value->>'end')::int-(value->>'start')::int)
                 from jsonb_array_elements(t->'week')))
$$;
revoke all on function wv_interno.turno_dia(uuid,uuid,date),
 wv_interno.menor_turno(jsonb) from public,anon,authenticated;

-- Preserva as permissões restritas estabelecidas em piloto.sql.
create or replace function wv_interno.salvar_turno(unidade uuid, profissional uuid, dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  campos constant text[]:=array['start','end','step','prep','lead','cancel'];
  proprios constant text[]:=array['start','end','prep','week'];
  jornada jsonb;
  trabalha boolean:=false;
begin
  if not wv_interno.equipe(unidade,profissional) then
    raise exception 'Perfil indisponível' using errcode='42501';
  end if;
  -- Coordena a primeira gravação e as reservas mesmo antes de existir uma regra.
  perform from public.profissionais where loja_id=unidade and id=profissional and usuario_id is not null for update;
  if not found then raise exception 'Perfil indisponível' using errcode='42501'; end if;
  if jsonb_typeof(dados) is distinct from 'object' then
    raise exception 'Dados do turno inválidos' using errcode='23514';
  end if;
  if not (dados ?& campos) or dados-campos-'week'<>'{}'::jsonb or exists (
    select from jsonb_each(dados-'week') where jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,5}$'
  ) then raise exception 'Dados do turno inválidos' using errcode='23514'; end if;
  if not wv_interno.equipe(unidade,null,true) and
      dados-proprios<>wv_interno.turno_atual(unidade,profissional)-proprios then
    raise exception 'Somente o dono altera regras gerais' using errcode='42501';
  end if;
  if dados ? 'week' then
    if jsonb_typeof(dados->'week')<>'array' then raise check_violation; end if;
    if jsonb_array_length(dados->'week')<>7 then raise check_violation; end if;
    for jornada in select value from jsonb_array_elements(dados->'week') loop
      continue when jornada='null'::jsonb;
      if jsonb_typeof(jornada)<>'object' then raise check_violation; end if;
      if not (jornada ?& array['start','end']) or jornada-array['start','end']<>'{}'::jsonb
         or exists(select from jsonb_each(jornada) where jsonb_typeof(value)<>'number'
                    or value::text !~ '^[0-9]{1,4}$') then raise check_violation; end if;
      if (jornada->>'end')::int>1439 then raise check_violation; end if;
      trabalha:=true;
    end loop;
    if not trabalha then raise check_violation using message='Informe ao menos um dia de atendimento'; end if;
  end if;
  if (dados->>'end')::int>1439 or (dados->>'step')::int not between 1 and 120
     or (dados->>'prep')::int>120 or (dados->>'lead')::int>10080 or (dados->>'cancel')::int>168
     or wv_interno.menor_turno(dados) <
        (dados->>'prep')::int+coalesce((select max(duracao) from public.servicos where loja_id=unidade),1)
  then raise exception 'Confira os limites do turno' using errcode='23514'; end if;
  insert into wv_interno.turnos(loja_id,profissional_id,dados,alterado_por)
    values(unidade,profissional,dados,auth.uid())
    on conflict (loja_id,profissional_id) do update set
      dados=excluded.dados,alterado_por=excluded.alterado_por,alterado_em=excluded.alterado_em;
  return dados;
end $$;

create or replace function wv_interno.reservar() returns trigger
language plpgsql security definer set search_path='' as $$
declare
    turno jsonb;
    momento timestamp:=new.inicio at time zone 'America/Sao_Paulo';
    agora timestamp:=wv_interno.agora_loja();
    minuto int:=extract(hour from momento)::int*60+extract(minute from momento)::int;
begin
    if tg_op='UPDATE' and new.inicio=old.inicio then return new; end if;
    perform from public.profissionais where id=new.profissional_id and loja_id=new.loja_id and usuario_id is not null for share;
    if not found then raise exception 'Profissional indisponível' using errcode='23503'; end if;
    turno:=wv_interno.turno_dia(new.loja_id,new.profissional_id,momento::date);
    if turno is null then raise check_violation using message='Dia de folga'; end if;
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
        perform from public.profissionais where id=profissional and loja_id=unidade and usuario_id is not null for share;
        if not found then raise exception 'Profissional indisponível' using errcode='23503'; end if;
        turno:=wv_interno.turno_dia(unidade,profissional,dia);
        if turno is null or chave is null or dia is null or inicio is null or fim is null or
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

-- Uma versão por dia de alteração. A última edição do dia vale até a seguinte.
-- Não guardar identidade, regras de cancelamento ou dados de clientes neste histórico.
create table if not exists wv_interno.historico_turnos (
  loja_id uuid not null,
  profissional_id uuid not null,
  dia date not null,
  escala jsonb not null,
  primary key (loja_id,profissional_id,dia),
  foreign key (loja_id,profissional_id) references public.profissionais(loja_id,id)
);
alter table wv_interno.historico_turnos enable row level security;
revoke all on wv_interno.historico_turnos from public,anon,authenticated;

create or replace function wv_interno.jornada_historica(dados jsonb)
returns jsonb language sql immutable strict set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object(
   'start',dados->'start','end',dados->'end','week',dados->'week'))
$$;
revoke all on function wv_interno.jornada_historica(jsonb) from public,anon,authenticated;

create or replace function wv_interno.registrar_historico_turno()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 pessoa uuid;
 instante timestamptz;
 dados jsonb;
begin
 if tg_table_schema='public' and tg_table_name='profissionais' then
   pessoa:=new.id;
   instante:=clock_timestamp();
   dados:=wv_interno.turno_atual(new.loja_id,pessoa);
 else
   pessoa:=new.profissional_id;
   instante:=new.alterado_em;
   dados:=new.dados;
 end if;
 insert into wv_interno.historico_turnos(loja_id,profissional_id,dia,escala)
 values(new.loja_id,pessoa,(instante at time zone 'America/Sao_Paulo')::date,
        wv_interno.jornada_historica(dados))
 on conflict(loja_id,profissional_id,dia) do update set escala=excluded.escala;
 return new;
end $$;
revoke all on function wv_interno.registrar_historico_turno() from public,anon,authenticated;

create or replace trigger historico_turno_novo after insert on public.profissionais
 for each row execute function wv_interno.registrar_historico_turno();
create or replace trigger historico_turno_edicao after insert or update of dados on wv_interno.turnos
 for each row execute function wv_interno.registrar_historico_turno();

-- A data da última gravação é o primeiro dado comprovável em instalações anteriores.
-- Sem gravação anterior só conhecemos a regra padrão a partir desta migração.
insert into wv_interno.historico_turnos(loja_id,profissional_id,dia,escala)
select p.loja_id,p.id,(coalesce(t.alterado_em,clock_timestamp()) at time zone 'America/Sao_Paulo')::date,
       wv_interno.jornada_historica(wv_interno.turno_atual(p.loja_id,p.id))
from public.profissionais p
left join wv_interno.turnos t on t.loja_id=p.loja_id and t.profissional_id=p.id
where p.usuario_id is not null and not exists (
 select from wv_interno.historico_turnos h where h.loja_id=p.loja_id and h.profissional_id=p.id)
on conflict do nothing;

create or replace function wv_interno.historico_turno(unidade uuid,profissional uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare perfil jsonb;
begin
 if profissional is null or not wv_interno.equipe(unidade,profissional)
    or not exists(select from public.profissionais where loja_id=unidade and id=profissional)
 then raise insufficient_privilege; end if;
 -- Somente o servidor da demonstração usa o papel wv_local sem contas reais.
 if session_user<>'wv_local' then
   perfil:=wv_interno.meu_perfil();
   if (perfil->>'unidade')::uuid is distinct from unidade then raise insufficient_privilege; end if;
 end if;
 return (select coalesce(jsonb_agg(escala||jsonb_build_object('date',dia) order by dia),'[]'::jsonb)
      from wv_interno.historico_turnos where loja_id=unidade and profissional_id=profissional);
end $$;

create or replace function public.wv_historico_turno(unidade uuid,profissional uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select wv_interno.historico_turno(unidade,profissional)
$$;
revoke all on function public.wv_historico_turno(uuid,uuid),wv_interno.historico_turno(uuid,uuid)
 from public,anon,authenticated;
grant execute on function public.wv_historico_turno(uuid,uuid),wv_interno.historico_turno(uuid,uuid)
 to authenticated;
