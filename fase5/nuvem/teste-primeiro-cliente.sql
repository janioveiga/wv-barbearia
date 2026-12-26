-- Somente em banco descartável, com identidades simuladas.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('11000000-0000-4000-8000-00000000000'||n)::uuid,
  case n when 1 then '  ANA@EXAMPLE.ORG ' when 2 then 'bruno@example.org'
    when 3 then 'pendente@example.org' when 4 then null when 5 then 'novo@example.org'
    when 6 then 'dono@example.org' when 7 then 'outra@example.org' end,
  case when n<>3 then now() end from generate_series(1,7) n;
set local role authenticated;
do $$ begin
 if has_function_privilege('anon','public.wv_primeiro_cliente(text)','execute')
 or has_function_privilege('anon','wv_interno.primeiro_cliente(text)','execute')
 or has_table_privilege('authenticated','public.clientes','SELECT,INSERT,UPDATE,DELETE')
 or has_table_privilege('authenticated','wv_interno.eventos_vinculo','SELECT,INSERT,UPDATE,DELETE')
 then raise exception 'Permissões excessivas'; end if;
 perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000001',true);
 begin perform public.wv_primeiro_cliente('Ana'); raise exception 'Sem loja';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.lojas(id,nome) values ('22000000-0000-4000-8000-000000000001','WV');
insert into public.profissionais(loja_id,usuario_id,nome,dono)
 values ('22000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000006','Dono',true);
insert into public.clientes(id,loja_id,nome,email,usuario_id) values
 ('33000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','Bruno','bruno@example.org',null),
 ('33000000-0000-4000-8000-000000000002','22000000-0000-4000-8000-000000000001','Maria','antigo@example.org','11000000-0000-4000-8000-000000000005');
set local role authenticated;
do $$
declare
 base constant text:='11000000-0000-4000-8000-00000000000';
 codigo uuid;
 invalido text;
begin
 perform set_config('request.jwt.claim.sub',base||6,true);
 codigo:=(public.wv_convite('33000000-0000-4000-8000-000000000001')->>'code')::uuid;
 foreach invalido in array array['',base||2,base||3,base||4,base||5,base||9] loop
  perform set_config('request.jwt.claim.sub',invalido,true);
  begin perform public.wv_primeiro_cliente('Alterado'); raise exception 'Conta não elegível';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',base||1,true);
 foreach invalido in array array[null,'','   ',repeat('a',51),E'Ana\nS','123','<Ana>'] loop
  begin perform public.wv_primeiro_cliente(invalido); raise exception 'Nome inválido aceito';
  exception when check_violation then null; end;
 end loop;
 if public.wv_primeiro_cliente('  Ana   Luís  ') is distinct from '{"linked":true}'::jsonb
 or public.wv_autoatendimento('catalogo')->>'name' is distinct from 'WV'
 then raise exception 'Ficha ou catálogo incorretos'; end if;
 begin perform public.wv_primeiro_cliente('Outra'); raise exception 'Ficha repetida';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',base||2,true);
 begin perform public.wv_autoatendimento('catalogo'); raise exception 'Vínculo por e-mail sem convite';
 exception when insufficient_privilege then null; end;
 if public.wv_aceitar_convite(codigo) is distinct from '{"linked":true}'::jsonb
 then raise exception 'Convite invalidado indevidamente'; end if;
end $$;
reset role;
insert into public.lojas(id,nome) values ('22000000-0000-4000-8000-000000000002','Outra');
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000007',true);
 begin perform public.wv_primeiro_cliente('Outra'); raise exception 'Loja ambígua';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.clientes)<>3
 or not exists(select from public.clientes where nome='Ana Luís' and email='ana@example.org'
   and usuario_id='11000000-0000-4000-8000-000000000001' and cadastrado_por=usuario_id)
 or not exists(select from public.clientes where nome='Bruno' and email='bruno@example.org'
   and usuario_id='11000000-0000-4000-8000-000000000002')
 or not exists(select from public.clientes where nome='Maria' and email='antigo@example.org'
   and usuario_id='11000000-0000-4000-8000-000000000005')
 or (select count(*) from wv_interno.eventos_vinculo where acao='primeiro_cliente')<>1
 or not exists(select from wv_interno.eventos_vinculo e join public.clientes c
     on c.loja_id=e.loja_id and c.id=e.cliente_id and c.usuario_id=e.autor
     where e.acao='primeiro_cliente' and c.nome='Ana Luís' and to_jsonb(e)::text not like '%@%')
 then raise exception 'Ficha ou histórico incorretos'; end if;
 raise notice 'OK | Primeira ficha, loja única, nome, confirmação, conflito, convite preservado, catálogo e histórico';
end $$;
rollback;
