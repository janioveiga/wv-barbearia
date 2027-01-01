-- Após piloto.sql e desempenho.sql. As chamadas não aceitam identificação da equipe.
-- Evita trazer reservas antigas para o aparelho apenas para classificar o cliente.
create index if not exists reservas_visitas_anteriores_idx
 on public.reservas(loja_id,profissional_id,cliente_id,inicio) where status='concluido';

create or replace function wv_interno.validar_agenda(dados jsonb,campos text[])
returns void language plpgsql set search_path='' as $$
declare
 uuid4 constant text:='^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
begin
 if jsonb_typeof(dados) is distinct from 'object' then
   raise exception 'Objeto inválido' using errcode='23514';
 end if;
 if not (dados ?& campos) or dados-campos<>'{}'::jsonb or
    exists(select from jsonb_each(dados) where value='null'::jsonb
       or (key in ('id','client','version') and dados->>key !~ uuid4)
       or (key in ('start','end') and value::text !~ '^[0-9]{1,4}$')) or
    dados->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
   raise exception 'Dados inválidos' using errcode='23514';
 end if;
end $$;
revoke all on function wv_interno.validar_agenda(jsonb,text[]) from public,anon,authenticated;

create or replace function wv_interno.piloto_agenda(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 perfil jsonb:=wv_interno.meu_perfil();
 unidade uuid:=(perfil->>'unidade')::uuid;
 profissional uuid:=(perfil->>'profissional')::uuid;
 campos text[]:=array['id','client','service','date','time','status','paid'];
 agora timestamp:=wv_interno.agora_loja();
 hoje date:=agora::date;
 servico uuid;
 depois uuid;
 tamanho constant integer:=case when acao='ler_lote' then 500 else 100 end;
begin
 if perfil is null then raise insufficient_privilege; end if;
 if acao in ('ler','ler_lote') then
   if acao='ler_lote' and not (dados ? 'after') then raise check_violation using message='Continuação ausente'; end if;
   if dados ? 'after' then
     perform wv_interno.validar_agenda(dados,array['after']);
     if dados->>'after' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       then raise check_violation using message='Continuação de agenda inválida'; end if;
     depois:=(dados->>'after')::uuid;
   else
     perform wv_interno.validar_agenda(dados,'{}');
   end if;
 elsif acao in ('criar','alterar') then
   if acao='alterar' then campos:=array_append(campos,'version'); end if;
   perform wv_interno.validar_agenda(dados,campos);
   if dados->>'service' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or dados->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or dados->>'status' not in ('agendado','iniciado','concluido','falta','cancelado')
      or jsonb_typeof(dados->'paid')<>'boolean' then
     raise exception 'Dados da reserva inválidos' using errcode='23514';
   end if;
   if (dados->>'date')::date not between hoje-120 and hoje+60 or
      (dados->>'status' not in ('agendado','cancelado')
       and (dados->>'date')::date+(dados->>'time')::time>agora) then
     raise exception 'Confira o dia e a hora da reserva' using errcode='23514';
   end if;
   servico:=(dados->>'service')::uuid;
   if acao='criar' and not exists(select from public.servicos where loja_id=unidade and id=servico)
   then raise exception 'Serviço indisponível' using errcode='23503'; end if;
   -- A migração 005 verifica a versão, o cliente, o turno e as condições de pagamento.
   perform wv_interno.agendar(unidade,profissional,servico,acao='criar',dados);
 else raise exception 'Operação inválida' using errcode='23514';
 end if;
 -- A ordem do cursor usa uma chave imutável. Remarcar não desloca a reserva entre páginas.
 return (with lote as materialized (
   select r.* from public.reservas r
   where r.loja_id=unidade and r.profissional_id=profissional
     and r.inicio>=hoje-120 and r.inicio<hoje+61 and (depois is null or r.id>depois)
   order by r.id limit (tamanho+1)
 )
 select jsonb_build_object('bookings',coalesce(jsonb_agg(jsonb_build_object(
   'date',to_char(r.inicio,'YYYY-MM-DD'),'time',to_char(r.inicio,'HH24:MI'),
   'min',r.duracao,'prep',r.preparo,'id',r.id,'client',r.cliente_id,'name',c.nome,
   'priorVisit',exists(select from public.reservas anterior
     where anterior.loja_id=r.loja_id and anterior.profissional_id=r.profissional_id
       and anterior.cliente_id=r.cliente_id and anterior.status='concluido'
       and anterior.inicio<hoje-120),
   'service',r.servico_id,'status',r.status,'paid',p.reserva_id is not null,'version',r.versao,
   'receivedDate',to_char(p.recebido_em,'YYYY-MM-DD'),'price',r.preco/100.0
 ) order by r.inicio,r.id),'[]'::jsonb))
 || case when (select count(*) from lote)>tamanho
      then jsonb_build_object('next',(select id from lote order by id offset (tamanho-1) limit 1),'lote',500)
      else '{}'::jsonb end
 from (select * from lote order by id limit tamanho) r
 join public.clientes c on c.id=r.cliente_id and c.loja_id=r.loja_id
 left join public.recebimentos p on p.reserva_id=r.id);
exception when datetime_field_overflow or invalid_datetime_format then
 raise exception 'Data inválida' using errcode='23514';
end $$;

create or replace function wv_interno.piloto_pausas(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 perfil jsonb:=wv_interno.meu_perfil();
 unidade uuid:=(perfil->>'unidade')::uuid;
 profissional uuid:=(perfil->>'profissional')::uuid;
 hoje date:=wv_interno.agora_loja()::date;
begin
 if perfil is null then raise insufficient_privilege; end if;
 if acao='ler' then perform wv_interno.validar_agenda(dados,'{}');
 elsif acao='bloquear' then perform wv_interno.validar_agenda(dados,array['id','date','start','end']);
 elsif acao='desbloquear' then perform wv_interno.validar_agenda(dados,array['id']);
 else raise exception 'Operação inválida' using errcode='23514';
 end if;
 if acao<>'ler' then perform wv_interno.pausas(unidade,profissional,acao,dados); end if;
 return (select jsonb_build_object('blocks',coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'date',to_char(de,'YYYY-MM-DD'),
   'start',extract(hour from de)*60+extract(minute from de),
   'end',extract(hour from ate)*60+extract(minute from ate)
 ) order by de),'[]'::jsonb)) from (
   select id,lower(periodo) as de,upper(periodo) as ate from wv_interno.ocupacoes
   where pausa and removido_em is null and loja_id=unidade and profissional_id=profissional
     and lower(periodo)>=hoje-120 and lower(periodo)<hoje+61
 ) as blocos);
exception when datetime_field_overflow or invalid_datetime_format then
 raise exception 'Data inválida' using errcode='23514';
end $$;

create or replace function public.wv_agenda(acao text,dados jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.piloto_agenda(acao,dados)
$$;
create or replace function public.wv_pausas(acao text,dados jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.piloto_pausas(acao,dados)
$$;
revoke all on function public.wv_agenda(text,jsonb),public.wv_pausas(text,jsonb),
 wv_interno.piloto_agenda(text,jsonb),wv_interno.piloto_pausas(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_agenda(text,jsonb),public.wv_pausas(text,jsonb),
 wv_interno.piloto_agenda(text,jsonb),wv_interno.piloto_pausas(text,jsonb) to authenticated;
notify pgrst,'reload schema';
