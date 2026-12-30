-- Aplicar após agenda.sql. Apenas alterações confirmadas desde a instalação.
-- Os UUIDs são pseudônimos internos e continuam sujeitos ao controle de acesso.
-- Convites, exportação de feedback e transições de status têm trilhas próprias.
create table if not exists wv_interno.auditoria (
 id uuid primary key default gen_random_uuid(),
 instante timestamptz not null default clock_timestamp(),
 loja_id uuid not null,
 autor uuid, -- nulo em operações administrativas sem sessão de usuário
 origem text not null,
 acao text not null check (acao in ('INSERT','UPDATE','DELETE')),
 registro uuid not null,
 mes date, -- completa a chave composta de metas
 campos text[] not null default '{}'
);
alter table wv_interno.auditoria enable row level security;
revoke all on wv_interno.auditoria from public,anon,authenticated;
create index if not exists auditoria_por_loja on wv_interno.auditoria(loja_id,instante);

create or replace function wv_interno.auditar_mudanca()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 linha jsonb;
 unidade uuid;
 chave uuid;
 competencia date;
 alterados text[]:='{}';
begin
 if tg_op='DELETE' then linha:=to_jsonb(old); else linha:=to_jsonb(new); end if;

 -- A ocupação de uma reserva é uma cópia derivada do agendamento.
 if tg_table_name='ocupacoes' and not (linha->>'pausa')::boolean then return null; end if;
 if tg_op='UPDATE' then
  -- Somente os nomes das colunas. Nunca guardar conteúdo anterior ou novo.
  select array_agg(k order by k) into alterados
    from jsonb_object_keys(linha) as colunas(k)
    where linha->k is distinct from to_jsonb(old)->k;
  if alterados is null then return null; end if;
 end if;
 unidade:=(linha->>'loja_id')::uuid;
 chave:=(linha->>'id')::uuid;
 case tg_table_name
  when 'lojas' then unidade:=chave;
  when 'recebimentos' then
   chave:=(linha->>'reserva_id')::uuid;
   select r.loja_id into strict unidade from public.reservas r where r.id=chave;
  when 'metas' then
   chave:=unidade;
   competencia:=(linha->>'mes')::date;
  when 'turnos' then chave:=(linha->>'profissional_id')::uuid;
  else null;
 end case;
 insert into wv_interno.auditoria(loja_id,autor,origem,acao,registro,mes,campos)
 values(unidade,auth.uid(),tg_table_name,tg_op,chave,competencia,alterados);
 return null;
end $$;
revoke all on function wv_interno.auditar_mudanca() from public,anon,authenticated;

do $$
declare
 tabela regclass;
begin
 foreach tabela in array array[
  'public.lojas','public.profissionais','public.clientes','public.servicos','public.reservas',
  'public.recebimentos','public.despesas','public.metas','wv_interno.turnos','wv_interno.ocupacoes'
 ]::regclass[] loop
  execute format('create or replace trigger auditar_mudanca after insert or update or delete on %s
    for each row execute function wv_interno.auditar_mudanca()',tabela);
 end loop;
end $$;
