-- Escritas da agenda local. Cada versão corresponde a uma edição confirmada.
alter table public.reservas add column if not exists versao uuid not null default gen_random_uuid();

-- Registro separado para mudanças de horário e correções de recebimentos.
-- Apenas a função interna escreve aqui. Não inclui nome ou contato do cliente.
create table if not exists wv_interno.movimentos (
    id uuid primary key default gen_random_uuid(),
    reserva_id uuid not null references public.reservas,
    autor uuid not null,
    modificado_em timestamptz not null default clock_timestamp(),
    inicio_anterior timestamptz,
    inicio_novo timestamptz not null,
    recebido_antes timestamptz,
    recebido_depois timestamptz,
    versao uuid not null unique
);
alter table wv_interno.movimentos enable row level security;
revoke all on wv_interno.movimentos from public, anon, authenticated;

-- Versão local com expediente e preparo fixos. Não conceder permissão geral
-- para alterar inícios ou apagar pagamentos. A função valida o vínculo da equipe.
create or replace function wv_interno.agendar(
    unidade uuid, profissional uuid, servico uuid, criar boolean, dados jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
    chave uuid := (dados->>'id')::uuid;
    pessoa uuid := (dados->>'client')::uuid;
    situacao text := dados->>'status';
    pago boolean := (dados->>'paid')::boolean;
    instante timestamptz := ((dados->>'date')::date + (dados->>'time')::time) at time zone 'America/Sao_Paulo';
    hora time := (instante at time zone 'America/Sao_Paulo')::time;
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
       hora < time '09:00' or hora >= time '19:00' or
       extract(minute from hora)::int % 10 <> 0 or extract(second from hora)<>0 then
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
    if upper(atual.periodo)>((dados->>'date')::date + time '19:00') at time zone 'America/Sao_Paulo' then
        raise exception 'Fora do turno' using errcode='23514';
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
