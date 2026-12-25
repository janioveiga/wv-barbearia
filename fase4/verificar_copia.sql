-- Conferência independente após test.sql, antes e depois da restauração.
-- Funciona também após concorrencia.sql. Preserva todos os registros.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
do $$
begin
  if exists(select 1 from public.despesas)
  or exists(select 1 from public.reservas where profissional_id <> '00000000-0000-0000-0000-000000000003')
  or (select sum(caixa) from public.relatorio_diario where dia='2026-01-06') is distinct from 4500
  then raise exception 'Permissões ou caixa do barbeiro divergentes'; end if;
end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
do $$
begin
  if (select sum(valor) from public.despesas) is distinct from 2300
  or (select count(*) from public.clientes) <> 2
  or (select count(*) from public.reservas where inicio='2026-01-05 10:00-03') <> 2
  then raise exception 'Permissões ou dados do dono divergentes'; end if;
end $$;
rollback;
