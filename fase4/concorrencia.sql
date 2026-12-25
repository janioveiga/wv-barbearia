-- Após test.sql, em duas sessões no banco local de teste.
-- Iniciar A com psql -v pausa=3; ao ver a mensagem, iniciar B com -v pausa=0.
-- A confirma e B deve receber 23P01. Conferir que só uma reserva foi criada.
\set ON_ERROR_STOP on
\set VERBOSITY verbose
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
insert into public.reservas(loja_id, profissional_id, cliente_id, servico_id, inicio)
values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000005','2026-01-06 10:00-03');
\echo Reserva inserida, aguardando confirmação
select pg_sleep(:pausa);
commit;
