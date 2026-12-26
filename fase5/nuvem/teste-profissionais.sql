-- Exclusivo da instância descartável. Contas e dados fictícios.
begin;
set local timezone='UTC';
insert into auth.users(id,email,email_confirmed_at)
 select ('11000000-0000-4000-8000-00000000000'||n)::uuid,'p'||n||'@example.org',
 case when n<>6 then now() end from generate_series(1,7) n;
insert into public.lojas(id,nome) select id,'Loja' from auth.users where email in ('p1@example.org','p5@example.org');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select id,id,id,'Lucas',true from public.lojas;
set local role authenticated;
do $$
declare
 base constant text:='11000000-0000-4000-8000-00000000000';
 pedido jsonb:='{"name":" Ana  Dias ","email":" P2@EXAMPLE.ORG "}';
 lista jsonb;
 item jsonb;
 convite uuid;
begin
 if has_function_privilege('anon','public.wv_profissionais(text,jsonb)','execute')
 or has_function_privilege('anon','public.wv_convite_equipe(text,uuid)','execute')
 or has_function_privilege('anon','wv_interno.convite_equipe(text,uuid)','execute')
 or has_table_privilege('authenticated','wv_interno.convites_equipe','SELECT,INSERT,UPDATE,DELETE')
 or has_function_privilege('anon','wv_interno.profissionais(text,jsonb)','execute')
 or has_table_privilege('authenticated','wv_interno.eventos_equipe','SELECT,INSERT,UPDATE,DELETE')
 or has_table_privilege('authenticated','public.profissionais','SELECT,INSERT,UPDATE,DELETE')
 then raise exception 'Permissões'; end if;
 perform set_config('request.jwt.claim.sub',base||1,true);
 if jsonb_array_length(public.wv_profissionais('ler','{}')->'professionals')<>1 then raise exception 'Escopo'; end if;
 for item in select value from jsonb_array_elements(
 '[{"name":""},{"name":1},{"email":"sem"},{"email":"p6@example.org"},{"email":"desconhecido@example.org"},{"dono":true}]') loop
  begin perform public.wv_profissionais('criar',pedido||item); raise exception 'Aceitou %',item;
  exception when check_violation then null; end;
 end loop;
 begin perform public.wv_profissionais('criar',pedido||'{"email":"p5@example.org"}');
 raise exception 'Conta já associada'; exception when unique_violation then null; end;
 lista:=public.wv_profissionais('criar',pedido)->'professionals';
 if jsonb_array_length(lista)<>2 or (lista->1)-'id' is distinct from '{"name":"Ana Dias","owner":false,"pending":true}'::jsonb
 then raise exception 'Novo profissional incorreto %',lista; end if;
 begin perform public.wv_profissionais('criar',pedido); raise exception 'Aceitou conta duplicada';
 exception when unique_violation then null; end;
 begin perform public.wv_profissionais('renomear',jsonb_build_object('id',base||5,'name','Alterado'));
 raise exception 'Outra loja'; exception when insufficient_privilege then null; end;
 convite:=(lista#>>'{1,id}')::uuid;
 begin perform public.wv_profissionais('renomear',jsonb_build_object('id',convite,'name','Alterado'));
 raise exception 'Convite renomeado'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',base||3,true);
 if public.wv_convite_equipe('ler') is not null then raise exception 'Convite alheio'; end if;
 begin perform public.wv_convite_equipe('aceitar',convite); raise exception 'Aceite por terceiro';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',base||2,true);
 if public.wv_meu_perfil() is not null or public.wv_convite_equipe('ler') is distinct from
  jsonb_build_object('id',convite,'name','Ana Dias','shop','Loja') then raise exception 'Acesso antecipado'; end if;
 begin perform public.wv_convite_equipe('aceitar'); raise exception 'Aceite sem confirmação';
 exception when insufficient_privilege then null; end;
 if public.wv_convite_equipe('aceitar',convite) is distinct from '{"accepted":true}'::jsonb
 then raise exception 'Falha no aceite'; end if;
 begin perform public.wv_convite_equipe('aceitar',convite); raise exception 'Aceite repetido';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',base||1,true);
 lista:=public.wv_profissionais('ler')->'professionals';
 if lista#>'{1,pending}' is distinct from 'false'::jsonb then raise exception 'Ainda pendente'; end if;
 lista:=public.wv_profissionais('renomear',jsonb_build_object('id',lista->1->>'id','name','Ana'))->'professionals';
 if lista->1->>'name' is distinct from 'Ana' then raise exception 'Renomear'; end if;
 perform public.wv_profissionais('criar','{"email":"p3@example.org","name":"Bruno"}');
 begin perform public.wv_profissionais('criar','{"email":"p4@example.org","name":"Carlos"}');
 raise exception 'Excedeu limite'; exception when unique_violation then null; end;
 perform set_config('request.jwt.claim.sub',base||3,true);
 convite:=(public.wv_convite_equipe('ler')->>'id')::uuid;
 if public.wv_convite_equipe('recusar',convite) is distinct from '{"accepted":false}'::jsonb
 or public.wv_meu_perfil() is not null then raise exception 'Recusa incorreta'; end if;
 perform set_config('request.jwt.claim.sub',base||1,true);
 lista:=public.wv_profissionais('criar','{"email":"p3@example.org","name":"Bruno"}')->'professionals';
 perform set_config('request.jwt.claim.sub',base||3,true);
 begin perform public.wv_convite_equipe('aceitar',convite); raise exception 'Revisão antiga';
 exception when insufficient_privilege then null; end;
 perform public.wv_convite_equipe('aceitar',(public.wv_convite_equipe('ler')->>'id')::uuid);
 perform set_config('request.jwt.claim.sub',base||1,true);
 for item in select value from jsonb_array_elements(
 '[{"days":0},{"days":32},{"days":"1"},{"days":1.5},{"date":"2025-02-29"},{"date":"2026-1-1"},{"owner":true}]') loop
  begin perform public.wv_profissionais('resumo','{"date":"2026-01-01","days":1}'::jsonb||item); raise exception 'Aceitou %',item;
  exception when check_violation then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',base||2,true);
 if public.wv_meu_perfil()->>'nome' is distinct from 'Ana' then raise exception 'Acesso da profissional'; end if;
 begin perform public.wv_profissionais('ler','{}'); raise exception 'Leitura pelo barbeiro';
 exception when insufficient_privilege then null; end;
 begin perform public.wv_profissionais('resumo','{"date":"2026-01-01","days":1}'); raise exception 'Resumo pelo barbeiro';
 exception when insufficient_privilege then null; end;
 begin perform public.wv_profissionais('renomear',jsonb_build_object('id',base||1,'name','Novo'));
 raise exception 'Alteração pelo barbeiro'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.clientes(loja_id,nome,email) select id,'Lia','lia@example.org' from public.lojas;
insert into public.servicos(loja_id,nome,preco,duracao) select id,'Corte',4590,30 from public.lojas;
-- Reservas de um dia passado e pagamento tardio de um corte da véspera.
alter table public.reservas disable trigger reservar;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
 select p.loja_id,p.id,c.id,s.id,t,situacao,
  case when t='2026-01-01 14:00-03' then 3175 else 4590 end,30,5,tstzrange(t,t+interval '35 minutes')
 from public.profissionais p join public.clientes c using(loja_id) join public.servicos s using(loja_id)
 cross join (values ('2025-12-31 14:00-03'::timestamptz,'concluido'),('2026-01-01 11:00-03','iniciado'),
 ('2026-01-01 09:00-03','concluido'),('2026-01-01 10:00-03','agendado'),('2026-01-01 12:00-03','falta'),
 ('2026-01-01 13:00-03','cancelado'),('2026-01-01 14:00-03','concluido')) as horarios(t,situacao)
 where p.nome='Ana' or p.usuario_id='11000000-0000-4000-8000-000000000005';
alter table public.reservas enable trigger reservar;
insert into public.recebimentos(reserva_id,recebido_em)
 select id,case when inicio<'2026-01-01' then '2026-01-01 23:55-03'::timestamptz else '2026-01-02 00:00-03' end
 from public.reservas where status='concluido' and preco<>3175;
-- Somente despesas da loja do dono no intervalo consultado.
insert into public.despesas(id,loja_id,categoria,descricao,valor,data)
 select id,id,'Produtos','Cera',1290,'2026-01-01' from public.lojas;
insert into public.despesas(loja_id,categoria,descricao,valor,data)
 select id,'Produtos','Óleo',1400,'2026-01-02' from public.lojas;
set local role authenticated;
do $$
declare lista jsonb;
begin
 perform set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000001',true);
 lista:=public.wv_profissionais('resumo','{"date":"2026-01-01","days":1}');
 if lista->'expenses' is distinct from
   '[{"id":"11000000-0000-4000-8000-000000000001","item":"Cera","category":"Produtos","amount":12.90,"date":"2026-01-01"}]'::jsonb
 then raise exception 'Vazamento ou despesa incorreta'; end if;
 lista:=lista->'rows';
 if jsonb_array_length(lista)<>3 or (lista->0->'appointments') is distinct from '[]'::jsonb
 or (lista->1)-'id'-'appointments' is distinct from
   '{"name":"Ana","completed":2,"missed":1,"cancelled":1,"scheduled":2,"revenue":45.9,"billed":77.65,"unpaid":31.75}'::jsonb
 or lista#>'{1,appointments,0}' is distinct from '{"time":"09:00","client":"Lia","service":"Corte","status":"concluido"}'::jsonb
 or jsonb_array_length(lista#>'{1,appointments}')<>6
 or lista#>'{2,billed}' is distinct from '0'::jsonb or lista#>'{2,unpaid}' is distinct from '0'::jsonb
 then raise exception 'Resumo diário incorreto %',lista; end if;
 lista:=public.wv_profissionais('resumo','{"date":"2026-01-01","days":31}');
 if jsonb_array_length(lista->'expenses') is distinct from 2 or lista#>>'{expenses,0,item}' is distinct from 'Óleo'
 then raise exception 'Despesas mensais incorretas'; end if;
 lista:=lista->'rows';
 if (lista->1) ? 'appointments' or lista#>'{1,revenue}' is distinct from '91.80'::jsonb
 or lista#>'{1,billed}' is distinct from '77.65'::jsonb or lista#>'{1,unpaid}' is distinct from '31.75'::jsonb
 then raise exception 'Resumo mensal incorreto %',lista; end if;
 lista:=public.wv_profissionais('resumo','{"date":"2026-01-02","days":1}')->'rows';
 if lista#>'{1,revenue}' is distinct from '45.90'::jsonb or lista#>'{1,billed}' is distinct from '0'::jsonb
    or lista#>'{1,unpaid}' is distinct from '0'::jsonb
 then raise exception 'Recebimento tardio não separado da produção'; end if;
end $$;
reset role;
update auth.users set email_confirmed_at=null where email='p1@example.org';
set local role authenticated;
do $$ begin
 begin perform public.wv_profissionais('ler','{}'); raise exception 'Dono não confirmado';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from wv_interno.eventos_equipe)<>7 then raise exception 'Histórico incorreto'; end if;
 raise notice 'OK | Profissionais, acesso, limite, loja, horários, datas, recebimentos e histórico';
end $$;
rollback;
