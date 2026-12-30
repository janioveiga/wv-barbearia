-- PostgreSQL descartável com as identidades simuladas de fase4/perfis-teste.sql.
begin;
insert into auth.users(id,email,email_confirmed_at)
 select md5('conta-c'||n)::uuid,'conta'||n||'@example.org',case when n<>6 then now() end
 from generate_series(1,6) n;
insert into public.lojas(id,nome) values
 (md5('unidade-c1')::uuid,'A'),(md5('unidade-c2')::uuid,'B');
insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 select md5('prof-c'||n)::uuid,md5('unidade-c1')::uuid,md5('conta-c'||n)::uuid,'Equipe',n=1
 from generate_series(1,2) n;
insert into public.clientes(id,loja_id,nome,email,telefone,usuario_id,cadastrado_por)
 select md5('ficha-c'||n)::uuid,md5(case when n=5 then 'unidade-c2' else 'unidade-c1' end)::uuid,
 'Ana','conta'||n||'@example.org',case when n=4 then '+5538999999020' end,
 case when n in (3,4,6) then md5('conta-c'||n)::uuid end,
 md5(case when n=2 then 'conta-c2' else 'conta-c1' end)::uuid from generate_series(1,6) n;
set local role authenticated;
do $$
declare pedido uuid;
begin
 if has_function_privilege('anon','public.wv_solicitar_privacidade(text)','execute')
 or has_table_privilege('authenticated','wv_interno.pedidos_privacidade','select,insert,update,delete')
 then raise exception 'Permissões excessivas'; end if;
 perform set_config('request.jwt.claim.sub',md5('conta-c6')::uuid::text,true);
 begin perform public.wv_solicitar_privacidade('acesso');raise exception 'Sem confirmação';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',md5('conta-c3')::uuid::text,true);
 begin perform public.wv_solicitar_privacidade('campo livre');raise exception 'Texto livre';
 exception when invalid_parameter_value then null;end;
 pedido:=public.wv_solicitar_privacidade('exclusao');
 if pedido is null or pedido is distinct from public.wv_solicitar_privacidade('exclusao')
 then raise exception 'Protocolo duplicado';end if;
 perform set_config('request.jwt.claim.sub',md5('conta-c4')::uuid::text,true);
 if pedido=public.wv_solicitar_privacidade('exclusao') then raise exception 'Vazamento entre clientes';end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from wv_interno.pedidos_privacidade where cliente_id in (md5('ficha-c3')::uuid,md5('ficha-c4')::uuid)
 and loja_id=md5('unidade-c1')::uuid and concluido_em is null)<>2 then raise exception 'Fila'; end if;
end $$;
update wv_interno.pedidos_privacidade set concluido_em=clock_timestamp(),resultado='atendido'
 where cliente_id=md5('ficha-c3')::uuid and loja_id=md5('unidade-c1')::uuid and concluido_em is null;
set local role authenticated;
set local request.jwt.claim.sub to default;
do $$
begin
 perform set_config('request.jwt.claim.sub',md5('conta-c3')::uuid::text,true);
 perform public.wv_solicitar_privacidade('exclusao');
end $$;
reset role;
do $$
begin
 if (select count(*) from wv_interno.pedidos_privacidade where cliente_id=md5('ficha-c3')::uuid)<>2
 then raise exception 'Novo pedido não preservou o protocolo encerrado';end if;
end $$;
rollback;
