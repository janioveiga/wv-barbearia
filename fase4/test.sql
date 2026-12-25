-- Rodar com psql no banco local descartável recém-criado. Todos os dados são fictícios.
-- A transação só persiste se todos os testes passarem. As contas são simuladas.
\set ON_ERROR_STOP on
begin;
set local timezone = 'America/Sao_Paulo';

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select lpad(n::text,32,'0')::uuid
$$;
create function pg_temp.perfil(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.uid(n)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub',pg_temp.uid(n),'role','authenticated')::text,true);
end $$;
create function pg_temp.verificar(ok boolean, descricao text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Falhou: %', descricao; end if;
  raise notice 'OK | %', descricao;
end $$;

-- Loja 1, dono 2, barbeiro 3, clientes 4 e 7, serviço 5, reservas 6 e 8.
-- Loja 11, dono 12, cliente 14, serviço 15, reserva 16.
insert into public.lojas(id,nome,aberta) values (pg_temp.uid(1),'Teste A',true),(pg_temp.uid(11),'Teste B',true);
insert into public.profissionais(id,loja_id,usuario_id,nome,dono) values
  (pg_temp.uid(2),pg_temp.uid(1),pg_temp.uid(2),'Alex',true),
  (pg_temp.uid(3),pg_temp.uid(1),pg_temp.uid(3),'Bia',false),
  (pg_temp.uid(12),pg_temp.uid(11),pg_temp.uid(12),'Caio',true);
insert into public.servicos(id,loja_id,nome,preco,duracao,preparo)
  select pg_temp.uid(i+4),pg_temp.uid(i),'Corte',4500,40,5 from (values(1),(11)) x(i);
insert into public.clientes(id,loja_id,nome,email,usuario_id)
  select pg_temp.uid(i+3),pg_temp.uid(i),'Dani','Dani@EXAMPLE.INVALID',pg_temp.uid(i+3)
  from (values(1),(11)) x(i);
insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
  values (pg_temp.uid(16),pg_temp.uid(11),pg_temp.uid(12),pg_temp.uid(14),pg_temp.uid(15),'2026-01-05 10:00-03');

set local role authenticated;
select pg_temp.perfil(2);
update public.lojas set aberta=false where id=pg_temp.uid(1);
select pg_temp.verificar((select count(*)=1 and bool_and(not aberta) from public.lojas),'Dono fecha apenas sua loja');
insert into public.despesas(loja_id,categoria,valor,data) values (pg_temp.uid(1),'Produtos',2300,'2026-01-05');
insert into public.metas(loja_id,mes,valor) values (pg_temp.uid(1),'2026-01-01',900000);
select pg_temp.verificar((select sum(valor)=2300 from public.despesas where categoria='Produtos')
  and (select sum(valor)=900000 from public.metas),'Despesa por categoria e meta do mês');

update public.metas set valor=920000 where loja_id=pg_temp.uid(1);
select pg_temp.verificar((select sum(valor)=920000 from public.metas),'Dono atualiza meta');
select pg_temp.perfil(3);
do $$
begin
  update public.metas set valor=100;
  if found then raise exception 'Barbeiro alterou a meta'; end if;
end $$;
select pg_temp.verificar(not exists(select 1 from public.metas),'Meta restrita ao dono');
insert into public.clientes(id,loja_id,nome,telefone) values (pg_temp.uid(7),pg_temp.uid(1),'Dani','(38) 90000-0000');
select pg_temp.verificar((select count(*)=1 and bool_and(id=pg_temp.uid(7)) from public.clientes),'Barbeiro vê o cadastro criado e não lê os contatos dos demais');
select pg_temp.perfil(2);
select pg_temp.verificar((select count(*)=2 and max(telefone)='+5538900000000' from public.clientes where nome='Dani'),
 'Homônimos da mesma loja, telefone com código do país');
select pg_temp.perfil(3);
do $$
begin
  begin
    insert into public.clientes(loja_id,nome,email) values (pg_temp.uid(1),'Teste','dani@example.invalid');
    raise exception 'Aceitou e-mail duplicado';
  exception when unique_violation then null; end;
  begin
    insert into public.clientes(loja_id,nome,telefone) values (pg_temp.uid(1),'Teste','+55 38 90000-0000');
    raise exception 'Aceitou telefone duplicado';
  exception when unique_violation then null; end;
  begin
    insert into public.clientes(loja_id,nome) values (pg_temp.uid(1),'Teste');
    raise exception 'Aceitou cadastro sem contato';
  exception when check_violation then null; end;
  begin
    update public.lojas set aberta=true where id=pg_temp.uid(1);
    if found then raise exception 'Barbeiro alterou funcionamento'; end if;
  exception when insufficient_privilege then null; end;
  begin
    insert into public.despesas(loja_id,categoria,valor,data) values (pg_temp.uid(1),'Produtos',100,'2026-01-05');
    raise exception 'Barbeiro lançou despesa';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.verificar(not exists(select 1 from public.despesas),'Despesas ocultas do barbeiro');

select pg_temp.perfil(4);
select pg_temp.verificar((select count(*)=1 and bool_and(not aberta) from public.lojas where id=pg_temp.uid(1)),'Cliente vê loja fechada');
select pg_temp.verificar((select count(*)=1 and bool_and(id=pg_temp.uid(4)) from public.clientes),'Cliente vê só seu cadastro');
insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
values (pg_temp.uid(6),pg_temp.uid(1),pg_temp.uid(3),pg_temp.uid(4),pg_temp.uid(5),'2026-01-05 10:00-03');
do $$
begin
  begin
    insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
    values (pg_temp.uid(1),pg_temp.uid(3),pg_temp.uid(7),pg_temp.uid(5),'2026-01-05 11:00-03');
    raise exception 'Cliente reservou em nome de terceiro';
  exception when insufficient_privilege then null; end;
  begin
    update public.reservas set status='concluido' where id=pg_temp.uid(6);
    if found then raise exception 'Cliente concluiu serviço'; end if;
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.perfil(2);
insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
values (pg_temp.uid(8),pg_temp.uid(1),pg_temp.uid(2),pg_temp.uid(7),pg_temp.uid(5),'2026-01-05 10:00-03');
select pg_temp.verificar((select count(*)=2 from public.reservas),'Dono vê dois profissionais e nenhuma reserva da outra unidade');
select pg_temp.perfil(3);
select pg_temp.verificar((select count(*)=1 and bool_and(id=pg_temp.uid(6)) from public.reservas),'Barbeiro vê apenas a própria agenda');
do $$
begin
  begin
    insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
    values (pg_temp.uid(1),pg_temp.uid(3),pg_temp.uid(7),pg_temp.uid(5),'2026-01-05 10:44-03');
    raise exception 'Ignorou o tempo de preparo';
  exception when exclusion_violation then null; end;
end $$;
insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
values (pg_temp.uid(9),pg_temp.uid(1),pg_temp.uid(3),pg_temp.uid(7),pg_temp.uid(5),'2026-01-05 10:45-03');
update public.reservas set status='cancelado' where id=pg_temp.uid(9);
update public.reservas set status='falta' where id=pg_temp.uid(6);
select pg_temp.verificar((select sum(faltas)=1 and sum(cancelamentos)=1 and sum(faturamento)=0 from public.relatorio_diario),
 'Falta e cancelamento sem faturamento');
do $$
begin
  begin
    insert into public.recebimentos(reserva_id) values (pg_temp.uid(6));
    raise exception 'Aceitou recebimento para falta';
  exception when check_violation or insufficient_privilege then null; end;
end $$;
update public.reservas set status='agendado' where id=pg_temp.uid(6);
update public.reservas set status='concluido' where id=pg_temp.uid(6);
select pg_temp.verificar((select sum(faltas)=0 and sum(atendimentos)=1 and sum(faturamento)=4500 and sum(caixa)=0 from public.relatorio_diario),
 'Reversão e conclusão sem início, ainda a receber');
insert into public.recebimentos(reserva_id,recebido_em) values (pg_temp.uid(6),'2026-01-06 09:00-03');
do $$
begin
  begin
    insert into public.recebimentos(reserva_id,recebido_em) values (pg_temp.uid(6),'2026-01-06 09:00-03');
  exception when unique_violation then null; end;
end $$;
select pg_temp.verificar((select sum(caixa)=4500 and sum(caixa) filter(where dia='2026-01-06')=4500 from public.relatorio_diario),
 'Recebimento posterior contado uma única vez');
update public.reservas set status='falta' where id=pg_temp.uid(6);
select pg_temp.verificar((select sum(caixa)=0 and sum(faturamento)=0 from public.relatorio_diario),
 'Correção depois de receber retira valores do relatório');
update public.reservas set status='concluido' where id=pg_temp.uid(6);
select pg_temp.verificar((select sum(caixa)=4500 and sum(faturamento)=4500 from public.relatorio_diario),
 'Desfazer correção restaura valor sem duplicar');
select pg_temp.perfil(2);
update public.servicos set preco=6500,duracao=50,preparo=10 where id=pg_temp.uid(5);
select pg_temp.verificar((select preco=4500 and duracao=40 and preparo=5 from public.reservas where id=pg_temp.uid(6)),
 'Edição do serviço preserva condições da reserva');
select pg_temp.verificar((select count(*)>=3 from public.historico where reserva_id=pg_temp.uid(6)),'Histórico de mudanças');
select pg_temp.perfil(4);
select pg_temp.verificar((select count(*)=1 and bool_and(id=pg_temp.uid(6)) from public.reservas),'Cliente vê apenas sua reserva');
-- Simulação do serviço de verificação. Não dispara mensagens.
savepoint contatos;
reset role;
insert into auth.users(id,phone,phone_confirmed_at) values (pg_temp.uid(77),'5538900000000',null);
set local role authenticated;
select pg_temp.perfil(77);
select pg_temp.verificar(not public.vincular_cliente(pg_temp.uid(7)), 'Telefone sem confirmação não permite vínculo');
reset role;
update auth.users set phone_confirmed_at=now() where id=pg_temp.uid(77);
set local role authenticated;
select pg_temp.verificar(public.vincular_cliente(pg_temp.uid(7)), 'Vínculo após confirmação de telefone');
reset role;
update auth.users set phone='5538900000001', phone_confirmed_at=null where id=pg_temp.uid(77);
set local role authenticated;
select pg_temp.verificar(not public.atualizar_contato(pg_temp.uid(7),'telefone'), 'Recusa troca sem confirmação');
reset role;
update auth.users set phone_confirmed_at=now() where id=pg_temp.uid(77);
set local role authenticated;
select pg_temp.verificar(not public.atualizar_contato(pg_temp.uid(4),'telefone'), 'Recusa troca de contato de terceiro');
select pg_temp.verificar(public.atualizar_contato(pg_temp.uid(7),'telefone'), 'Aceita telefone confirmado da própria conta');
select pg_temp.verificar((select telefone='+5538900000001' from public.clientes where id=pg_temp.uid(7))
  and (select count(*)=2 and bool_and(cliente_id=pg_temp.uid(7)) from public.reservas), 'Troca preserva o histórico');
rollback to savepoint contatos;
commit;
