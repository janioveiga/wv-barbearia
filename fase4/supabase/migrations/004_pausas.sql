-- Uma única restrição protege a agenda mesmo quando duas transações
-- tentam marcar uma reserva e uma pausa no mesmo instante.
create table if not exists wv_interno.ocupacoes (
    pausa boolean not null,
    id uuid not null,
    loja_id uuid not null,
    profissional_id uuid not null,
    periodo tstzrange not null,
    criado_por uuid default auth.uid(),
    criado_em timestamptz not null default clock_timestamp(),
    removido_por uuid,
    removido_em timestamptz,
    primary key (pausa,id),
    foreign key (loja_id,profissional_id) references public.profissionais(loja_id,id),
    check (not isempty(periodo) and lower_inc(periodo) and not upper_inc(periodo)),
    exclude using gist (profissional_id with =, periodo with &&) where (removido_em is null)
);
alter table wv_interno.ocupacoes enable row level security;
revoke all on wv_interno.ocupacoes from public,anon,authenticated;

-- O banco já calcula o fim da reserva incluindo a preparação.
create or replace function wv_interno.sincronizar_ocupacao()
returns trigger language plpgsql security definer set search_path='' as $$
begin
    if tg_op <> 'INSERT' then
        delete from wv_interno.ocupacoes where not pausa and id=old.id;
    end if;
    if tg_op <> 'DELETE' and new.status not in ('falta','cancelado') then
        insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
        values (false,new.id,new.loja_id,new.profissional_id,new.periodo);
    end if;
    return null;
end $$;
revoke all on function wv_interno.sincronizar_ocupacao() from public,anon,authenticated;
create or replace trigger sincronizar_ocupacao after insert or update or delete on public.reservas
    for each row execute function wv_interno.sincronizar_ocupacao();

-- Preserva reservas que já existiam antes desta migração.
insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
select false,id,loja_id,profissional_id,periodo from public.reservas
where status not in ('falta','cancelado') on conflict (pausa,id) do nothing;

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
    hoje date := (current_timestamp at time zone zona)::date;
begin
    if profissional is null or not wv_interno.equipe(unidade,profissional) then
        raise exception 'Perfil indisponível' using errcode='42501';
    end if;
    if acao='bloquear' then
        if chave is null or dia is null or inicio is null or fim is null or
           dia not between hoje and hoje+60 or inicio<540 or fim>1140 or inicio>=fim or
           (dia=hoje and inicio<830) then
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
