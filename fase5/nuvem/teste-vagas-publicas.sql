-- Somente em PostgreSQL descartável com identidades simuladas.
begin;
create or replace function wv_interno.agora_loja() returns timestamp
 language sql stable set search_path='' as $$ select timestamp '2030-02-01 09:00' $$;
set local timezone='UTC';
set local role anon;
do $$ begin
 begin perform public.wv_vagas_publicas('catalogo','{}'); raise exception 'Sem loja não há catálogo';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.lojas(id,nome,aberta) values(md5('loja')::uuid,'Loja',false);
insert into public.servicos(id,loja_id,nome,preco,duracao)
 values(md5('servico')::uuid,md5('loja')::uuid,'Corte',4590,40);
insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 select md5('p'||i)::uuid,md5('loja')::uuid,md5('u'||i)::uuid,'Barbeiro '||i,i=1
 from generate_series(1,2) i;
insert into auth.users(id,email_confirmed_at)
 select md5('cliente'||i)::uuid,now() from generate_series(1,2) i;
insert into public.clientes(id,usuario_id,loja_id,nome,email)
 select md5('ficha'||i)::uuid,md5('cliente'||i)::uuid,md5('loja')::uuid,'Privado '||i,i||'@example.org'
 from generate_series(1,2) i;
insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
 values(true,gen_random_uuid(),md5('loja')::uuid,md5('p1')::uuid,'[2030-02-01 11:40-03,2030-02-01 12:00-03)');
set local role anon;
do $$
declare
 q jsonb:=jsonb_build_object('service',md5('servico')::uuid,'date','2030-02-01');
 item jsonb;
 vagas jsonb;
 operacao text;
begin
 if has_schema_privilege('anon','wv_interno','usage') or has_function_privilege('anon','public.wv_autoatendimento(text,jsonb)','execute')
    or has_table_privilege('anon','public.reservas','select,insert,update,delete')
    or has_table_privilege('anon','public.clientes','select,insert,update,delete')
 then raise exception 'Permissões excessivas para o visitante'; end if;
 item:=public.wv_vagas_publicas('catalogo');
 if item is distinct from jsonb_build_object('name','Loja','open',false,'today','2030-02-01','now','09:00:00',
    'services',jsonb_build_array(jsonb_build_object('id',md5('servico')::uuid,'name','Corte','price',45.90,'min',40)),
    'professionals',jsonb_build_array(jsonb_build_object('id',md5('p1')::uuid,'name','Barbeiro 1','cancel',2),
                                     jsonb_build_object('id',md5('p2')::uuid,'name','Barbeiro 2','cancel',2)))
 then raise exception 'Catálogo incompleto ou dados privados expostos'; end if;
 vagas:=public.wv_vagas_publicas('vagas',q);
 if vagas-'times'<>'{}' or not (vagas->'times' ?& array['11:00','12:00','18:10'])
    or (vagas->'times' ? '18:20') or jsonb_array_length(vagas->'times')<>(select count(distinct v) from jsonb_array_elements_text(vagas->'times') t(v))
 then raise exception 'Horários ausentes, duplicados ou informações adicionais'; end if;
 vagas:=public.wv_vagas_publicas('vagas',q||jsonb_build_object('professional',md5('p1')::uuid))->'times';
 if vagas ?| array['11:00','11:40'] or not vagas ?& array['10:50','12:00']
 then raise exception 'Pausa ou preparo ignorados'; end if;
 if public.wv_vagas_publicas('vagas',q||'{"date":"2030-04-03"}') is distinct from '{"times":[]}'::jsonb
 then raise exception 'Fora da janela de 60 dias'; end if;
 foreach operacao in array array['ler','criar','remarcar','cancelar'] loop
  begin perform public.wv_vagas_publicas(operacao,q); raise exception 'Operação privada permitida';
  exception when check_violation then null; end;
 end loop;
 for item in select value from jsonb_array_elements(
   '[{"id":"10000000-0000-4000-8000-000000000001"},{"client":"x"},{"loja":"x"},{"date":"2030-02-30"},
     {"professional":null},{"professional":"x"},{"service":false},{"date":null}]') loop
  begin perform public.wv_vagas_publicas('vagas',q||item); raise exception 'Parâmetro indevido';
  exception when check_violation then null; end;
 end loop;
 begin perform public.wv_vagas_publicas('catalogo',q);raise exception 'Catálogo aceitou parâmetros extras';
 exception when check_violation then null;end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 q jsonb:=jsonb_build_object('service',md5('servico')::uuid,'date','2030-02-01');
 pedido jsonb:=q||jsonb_build_object('id',gen_random_uuid(),'time','11:00','expectedCents',4590,'expectedMinutes',40);
 item jsonb;
begin
 perform set_config('request.jwt.claim.sub',md5('cliente1')::uuid::text,true);
 if public.wv_vagas_publicas('vagas',q) is distinct from public.wv_autoatendimento('vagas',q)
 then raise exception 'Oferta pública divergente'; end if;
 item:=public.wv_autoatendimento('criar',pedido);
 if public.wv_autoatendimento('criar',pedido) is distinct from item
 then raise exception 'Reenvio da mesma confirmação'; end if;
 perform set_config('request.jwt.claim.sub',md5('cliente2')::uuid::text,true);
 begin perform public.wv_autoatendimento('criar',pedido||jsonb_build_object('id',gen_random_uuid()));
   raise exception 'Duas confirmações para a última vaga'; exception when exclusion_violation then null;end;
end $$;
reset role;
set local role anon;
do $$
declare q jsonb:=jsonb_build_object('service',md5('servico')::uuid,'date','2030-02-01');
begin
 if public.wv_vagas_publicas('vagas',q)->'times' ? '11:00'
 then raise exception 'Horário ocupado oferecido ao visitante'; end if;
end $$;
reset role;
insert into public.lojas(nome) values('Outra');
set local role anon;
do $$ begin
 begin perform public.wv_vagas_publicas('catalogo');raise exception 'Misturou unidades';
 exception when insufficient_privilege then null;end;
 begin perform public.wv_vagas_publicas('vagas',jsonb_build_object('service',md5('servico')::uuid,'date','2030-02-01'));
 raise exception 'Vagas de unidade ambígua';exception when insufficient_privilege then null;end;
 raise notice 'OK | Vagas públicas, privacidade, pausa, preparo, loja fechada, horários distintos, reenvio e conflito após login';
end $$;
rollback;
