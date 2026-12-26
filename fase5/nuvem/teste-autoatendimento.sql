-- Somente no PostgreSQL descartável, com auth simulada. Relógio fixo até o rollback.
begin;
create or replace function wv_interno.agora_loja() returns timestamp
language sql stable set search_path='' as $$ select timestamp '2030-02-01 09:00' $$;
insert into auth.users(id,email_confirmed_at)
 select ('10000000-0000-4000-8000-00000000000'||n)::uuid,case when n<>3 then now() end
 from generate_series(1,5) n;
insert into public.lojas(id,nome) values
 ('10000000-0000-4000-8000-000000000006','Teste'),
 ('10000000-0000-4000-8000-000000000007','Outra');
insert into public.clientes(id,usuario_id,loja_id,nome,email)
 select id,id,'10000000-0000-4000-8000-000000000006','Cliente',id||'@example.org'
 from auth.users where right(id::text,1) in ('1','2','3','4');
insert into public.clientes(usuario_id,loja_id,nome,email) values
 ('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000007','Ambíguo','duplo@example.org');
insert into public.profissionais(id,loja_id,usuario_id,nome)
 select ('20000000-0000-4000-8000-00000000000'||n)::uuid,
 ('10000000-0000-4000-8000-00000000000'||case when n=3 then 7 else 6 end)::uuid,
 gen_random_uuid(),'Teste' from generate_series(1,3) n;
insert into public.servicos(id,loja_id,nome,preco,duracao)
 select id,id,'Corte',4590,40 from public.lojas;
insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
 select true,gen_random_uuid(),loja_id,id,'[2030-02-01 11:40-03,2030-02-01 12:00-03)'
 from public.profissionais where id='20000000-0000-4000-8000-000000000001';
set local timezone='UTC';
set local role authenticated;
do $$
declare
 prefixo text:='10000000-0000-4000-8000-00000000000';
 p text:='20000000-0000-4000-8000-000000000001';
 pedido jsonb:=jsonb_build_object('id',gen_random_uuid(),'service',prefixo||'6',
 'expectedCents',4590,'expectedMinutes',40,'professional',p,'date','2030-02-01','time','11:00');
 reserva jsonb;
 chave jsonb;
 consulta jsonb:=pedido-array['expectedCents','expectedMinutes','id','time'];
 edicao jsonb;
 item jsonb;
begin
 if has_function_privilege('anon','public.wv_autoatendimento(text,jsonb)','execute')
 or has_function_privilege('anon','wv_interno.autoatendimento(text,jsonb)','execute')
 or has_function_privilege('authenticated','wv_interno.perfil_cliente()','execute')
 or has_table_privilege('authenticated','public.reservas','INSERT,UPDATE,SELECT')
 then raise exception 'Permissão excessiva'; end if;
 for n in 3..5 loop
   perform set_config('request.jwt.claim.sub',prefixo||n,true);
   begin perform public.wv_autoatendimento('ler'); raise exception 'Perfil inválido aceito';
   exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',prefixo||1,true);
 item:=public.wv_autoatendimento('catalogo');
 if item is distinct from '{
   "name":"Teste","now":"09:00:00","open":false,"today":"2030-02-01",
   "services":[{"id":"10000000-0000-4000-8000-000000000006","name":"Corte","min":40,"price":45.9}],
   "professionals":[{"id":"20000000-0000-4000-8000-000000000001","name":"Teste","cancel":2},
                    {"id":"20000000-0000-4000-8000-000000000002","name":"Teste","cancel":2}]
 }'::jsonb then raise exception 'Catálogo incorreto %',item; end if;
 begin perform public.wv_autoatendimento('catalogo','{"loja":"outra"}'); raise exception 'Aceitou loja';
 exception when check_violation then null; end;
 item:=public.wv_autoatendimento('vagas',consulta)->'times';
 if item is null or item ?| array['11:00','11:40','18:20'] or not item ?& array['10:50','12:00','18:10']
 then raise exception 'Pausa, preparo ou fim do turno incorreto'; end if;
 if not (public.wv_autoatendimento('vagas',consulta-'professional')->'times' ? '11:00')
 then raise exception 'Faltou horário do segundo profissional'; end if;
 for item in select value from jsonb_array_elements(
   '[{"client":"x"},{"price":1},{"paid":true},{"status":"concluido"},{"time":"10:01"},
     {"time":"18:20"},{"time":"08:00"},{"date":"2030-04-03"},{"date":"2030-02-30"},
     {"professional":null},{"service":"incorreto"}]') loop
   begin perform public.wv_autoatendimento('criar',pedido||item); raise exception 'Aceitou %',item;
   exception when check_violation then null; end;
 end loop;
 begin perform public.wv_autoatendimento('criar',pedido||jsonb_build_object('service',prefixo||7));
 raise exception 'Serviço de outra loja'; exception when foreign_key_violation then null; end;
 begin perform public.wv_autoatendimento('criar',pedido||'{"professional":"20000000-0000-4000-8000-000000000003"}');
 raise exception 'Profissional de outra loja'; exception when foreign_key_violation then null; end;
 begin perform public.wv_autoatendimento('criar',pedido); raise exception 'Preparo sobre pausa';
 exception when exclusion_violation then null; end;
 pedido:=pedido-'professional';
 for item in select value from jsonb_array_elements('[{"expectedCents":4500},{"expectedMinutes":35}]') loop
   begin perform public.wv_autoatendimento('criar',pedido||item);
   raise exception 'Confirmou com condições desatualizadas';
   exception when serialization_failure then null; end;
 end loop;
 begin perform public.wv_autoatendimento('criar',pedido-'expectedCents');
 raise exception 'Confirmou sem preço'; exception when check_violation then null; end;
 reserva:=public.wv_autoatendimento('criar',pedido)#>'{bookings,0}';
 if public.wv_autoatendimento('vagas',consulta-'professional')->'times' ? '11:00'
 then raise exception 'Vaga ocupada ainda disponível'; end if;
 if reserva->>'professional' is distinct from '20000000-0000-4000-8000-000000000002'
 or (reserva->>'price')::numeric is distinct from 45.9
 or reserva ?| array['client','name','email','phone'] then raise exception 'Retorno inválido %',reserva; end if;
 if public.wv_autoatendimento('criar',pedido) is distinct from jsonb_build_object('bookings',jsonb_build_array(reserva))
 then raise exception 'Pedido repetido'; end if;
 chave:=jsonb_build_object('id',reserva->>'id','version',reserva->>'version');
 perform set_config('request.jwt.claim.sub',prefixo||2,true);
 if public.wv_autoatendimento('ler') is distinct from '{"bookings":[]}'::jsonb then raise exception 'Leitura alheia'; end if;
 begin perform public.wv_autoatendimento('vagas',pedido-array['expectedCents','expectedMinutes','service','time']); raise exception 'Vagas alheias';
 exception when serialization_failure then null; end;
 begin perform public.wv_autoatendimento('cancelar',chave); raise exception 'Cancelou de outro cliente';
 exception when serialization_failure then null; end;
 begin perform public.wv_autoatendimento('criar',pedido||jsonb_build_object('id',gen_random_uuid()));
 raise exception 'Conflito'; exception when exclusion_violation then null; end;
 -- O segundo cliente ocupa o destino da remarcação.
 perform public.wv_autoatendimento('criar',pedido||jsonb_build_object('id',gen_random_uuid(),
 'professional', '20000000-0000-4000-8000-000000000002','time','13:00'));
 perform set_config('request.jwt.claim.sub',prefixo||1,true);
 item:=public.wv_autoatendimento('vagas',pedido-array['expectedCents','expectedMinutes','service','time'])->'times';
 if item is null or not item ? '11:10' or item ? '13:00' then raise exception 'Vagas de remarcação incorretas'; end if;
 begin perform public.wv_autoatendimento('vagas',consulta||jsonb_build_object('id',reserva->'id'));
 raise exception 'Remarcação trocou profissional'; exception when check_violation then null; end;
 begin perform public.wv_autoatendimento('remarcar',chave||'{"date":"2030-02-01","time":"13:00"}');
 raise exception 'Remarcou em horário ocupado'; exception when exclusion_violation then null; end;
 if public.wv_autoatendimento('ler') is distinct from jsonb_build_object('bookings',jsonb_build_array(reserva))
 then raise exception 'Conflito alterou a reserva original'; end if;
 edicao:=chave||'{"date":"2030-02-01","time":"12:00"}';
 reserva:=public.wv_autoatendimento('remarcar',edicao)#>'{bookings,0}';
 if reserva->>'time' is distinct from '12:00' then raise exception 'Não remarcou'; end if;
 begin perform public.wv_autoatendimento('cancelar',chave); raise exception 'Versão antiga';
 exception when serialization_failure then null; end;
 chave:=chave||jsonb_build_object('version',reserva->>'version');
 reserva:=public.wv_autoatendimento('cancelar',chave)#>'{bookings,0}';
 begin perform public.wv_autoatendimento('vagas',pedido-array['expectedCents','expectedMinutes','service','time']); raise exception 'Vagas de cancelada';
 exception when serialization_failure then null; end;
 if reserva->>'status' is distinct from 'cancelado' then raise exception 'Não cancelou'; end if;
 reserva:=public.wv_autoatendimento('criar',pedido||jsonb_build_object('id',gen_random_uuid(),
 'professional',p,'time','10:50'))#>'{bookings,0}';
 chave:=jsonb_build_object('id',reserva->>'id','version',reserva->>'version');
 begin perform public.wv_autoatendimento('vagas',jsonb_build_object('id',reserva->'id','date','2030-02-01'));
 raise exception 'Vagas fora do prazo'; exception when check_violation then null; end;
 begin perform public.wv_autoatendimento('cancelar',chave); raise exception 'Cancelou fora do prazo';
 exception when check_violation then null; end;
 begin perform public.wv_autoatendimento('remarcar',edicao||chave); raise exception 'Remarcou fora do prazo';
 exception when check_violation then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from wv_interno.movimentos where autor='10000000-0000-4000-8000-000000000001')<>4
 then raise exception 'Histórico inconsistente'; end if;
end $$;
-- O serviço muda depois da reserva. Uma pausa tem o mesmo UUID da reserva.
update public.servicos set duracao=70;
insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
 select true,id,loja_id,profissional_id,'[2030-02-01 16:00-03,2030-02-01 16:30-03)'
 from public.reservas where cliente_id='10000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
declare reserva jsonb; vagas jsonb;
begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 reserva:=public.wv_autoatendimento('ler')#>'{bookings,0}';
 vagas:=public.wv_autoatendimento('vagas',reserva-array['time','version','min','prep','price','status'])->'times';
 if vagas is null or not vagas ?& array['13:10','18:10'] or vagas ? '16:00'
 then raise exception 'Ignorou duração original ou pausa'; end if;
end $$;

-- Escala de um profissional. Domingo de folga, segunda com turno curto.
reset role;
update public.profissionais set usuario_id='10000000-0000-4000-8000-000000000005'
 where id='20000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare
 unidade uuid:='10000000-0000-4000-8000-000000000006';
 p uuid:='20000000-0000-4000-8000-000000000001';
 consulta jsonb:=jsonb_build_object('service',unidade,'professional',p,'date','2030-02-03');
 pedido jsonb:=jsonb_build_object('id',gen_random_uuid(),'time','09:00','expectedCents',4590,'expectedMinutes',70);
 base jsonb;
 escala jsonb;
 entrada jsonb;
begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
 base:=public.wv_turno(unidade,p);
 escala:=base||'{"week":[null,{"start":600,"end":685},null,null,null,null,null]}'::jsonb;
 for entrada in select value from jsonb_array_elements('[
   null,{},[],[null,null,null,null,null,null,null],
   [{"start":600,"end":674},null,null,null,null,null,null],
   [{"start":"600","end":700},null,null,null,null,null,null],
   [{"start":600,"end":700,"x":1},null,null,null,null,null,null],
   [{"start":600,"end":1440},null,null,null,null,null,null],
   [true,null,null,null,null,null,null]
 ]'::jsonb) loop
  begin
   perform public.wv_salvar_turno(unidade,p,base||jsonb_build_object('week',entrada));
   raise exception 'Escala inválida aceita %',entrada;
  exception when check_violation then null; end;
 end loop;
 perform public.wv_salvar_turno(unidade,p,escala);
 if public.wv_turno(unidade,p) is distinct from escala then raise exception 'Escala divergente'; end if;
 begin
  perform public.wv_pausas('bloquear',jsonb_build_object('id',gen_random_uuid(),'date','2030-02-03','start',600,'end',610));
  raise exception 'Bloqueou em dia de folga';
 exception when check_violation then null; end;
 begin
  perform public.wv_pausas('bloquear',jsonb_build_object('id',gen_random_uuid(),'date','2030-02-04','start',590,'end',610));
  raise exception 'Bloqueou fora do turno de segunda';
 exception when check_violation then null; end;
 begin perform public.wv_salvar_turno(unidade,p,escala||'{"step":15}'::jsonb);
  raise exception 'Aceitou regra geral do barbeiro';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 if public.wv_autoatendimento('vagas',consulta)->'times' is distinct from '[]'::jsonb
 or not (public.wv_autoatendimento('vagas',consulta-'professional')->'times' ? '09:00')
 then raise exception 'Folga não respeitada ou bloqueou outro profissional'; end if;
 begin perform public.wv_autoatendimento('criar',consulta||pedido);
  raise exception 'Reservou em folga'; exception when check_violation then null; end;
 consulta:=consulta||'{"date":"2030-02-04"}'::jsonb;
 if public.wv_autoatendimento('vagas',consulta)->'times' is distinct from '["10:00","10:10"]'::jsonb
 then raise exception 'Turno específico de segunda ignorado'; end if;
 begin perform public.wv_autoatendimento('criar',consulta||pedido);
  raise exception 'Reservou fora da escala'; exception when check_violation then null; end;
 perform public.wv_autoatendimento('criar',consulta||pedido||'{"time":"10:10"}'::jsonb);
 raise notice 'OK | Escala semanal, folga, permissão, vagas e reserva';
end $$;
rollback;
