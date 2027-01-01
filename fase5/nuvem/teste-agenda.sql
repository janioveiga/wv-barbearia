-- Apenas no banco descartável com auth simulada. Todas as alterações são revertidas.
begin;
set local timezone='America/Sao_Paulo';
insert into auth.users(id,email_confirmed_at) values
 ('10000000-0000-4000-8000-000000000001',now()),
 ('10000000-0000-4000-8000-000000000002',now()),
 ('10000000-0000-4000-8000-000000000003',null);
insert into public.lojas(id,nome) values('10000000-0000-4000-8000-000000000004','Teste');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select id,id,'10000000-0000-4000-8000-000000000004','Equipe fictícia',right(id::text,1)='1' from auth.users;
insert into public.clientes(id,loja_id,nome,email,cadastrado_por)
 values('10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000004','Teste',
 'teste@example.org','10000000-0000-4000-8000-000000000002');
insert into public.servicos(id,loja_id,nome,duracao,preco)
 values('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000004','Teste',40,4590);

-- Simula registros existentes sem depender da hora de execução do teste.
alter table public.reservas disable trigger reservar;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo)
 select c.loja_id,c.cadastrado_por,c.id,s.id,t,4590,40,5,tstzrange(t,t+interval '45 minutes')
 from public.clientes c join public.servicos s using(loja_id)
 cross join (values (current_date-121+time '10:00'),(current_date-1+time '10:00')) as datas(t);
alter table public.reservas enable trigger reservar;
insert into auth.users(id,email_confirmed_at) values ('10000000-0000-4000-8000-000000000007',now());
insert into public.lojas(id,nome) values('10000000-0000-4000-8000-000000000008','Outra unidade');
insert into public.profissionais(usuario_id,loja_id,nome,dono)
 values('10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000008','Outro dono',true);
insert into public.servicos(id,loja_id,nome,duracao,preco)
 values('10000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000008','Outro teste',30,2000);
set local timezone='UTC';
set local role authenticated;
do $$
declare
 hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
 r jsonb:=jsonb_build_object('id',gen_random_uuid(),'client','10000000-0000-4000-8000-000000000005',
   'service','10000000-0000-4000-8000-000000000006','date',hoje+1,'time','09:00','status','agendado','paid',false);
 b jsonb:=jsonb_build_object('id',gen_random_uuid(),'date',hoje+1,'start',580,'end',600);
 a jsonb;
 edicao jsonb;
 historica jsonb;
 situacao text;
begin
 if has_function_privilege('anon','public.wv_agenda(text,jsonb)','execute')
 or has_function_privilege('anon','public.wv_pausas(text,jsonb)','execute')
 or has_function_privilege('authenticated','wv_interno.agendar(uuid,uuid,uuid,boolean,jsonb)','execute')
 or has_function_privilege('authenticated','wv_interno.pausas(uuid,uuid,text,jsonb)','execute')
 then raise exception 'Permissões excessivas'; end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
 begin perform public.wv_agenda('ler','{}'); raise exception 'Conta pendente';
 exception when insufficient_privilege then null; end;
 begin perform public.wv_pausas('bloquear',b); raise exception 'Conta pendente';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 begin perform public.wv_agenda('criar',r||'{"price":1}'); raise exception 'Campo adicional';
 exception when check_violation then null; end;
 begin perform public.wv_agenda('criar',r||'{"time":"09:01"}'); raise exception 'Fora da grade';
 exception when check_violation then null; end;
 begin perform public.wv_pausas('bloquear',b||'{"start":"580"}'); raise exception 'Tipo incorreto';
 exception when check_violation then null; end;
 begin perform public.wv_agenda('criar',r||'{"service":"10000000-0000-4000-8000-000000000009"}');
   raise exception 'Serviço de outra unidade';
 exception when foreign_key_violation then null; end;
 begin perform public.wv_agenda('criar',r||jsonb_build_object('date',hoje+61));
   raise exception 'Reserva após o limite';
 exception when check_violation then null; end;
 a:=public.wv_agenda('criar',r);
 if jsonb_array_length(a->'bookings') is distinct from 2 or
    (a#>'{bookings,1}') @> (r||'{"price":45.90,"min":40,"prep":5,"name":"Teste"}') is not true or
    public.wv_agenda('criar',r) is distinct from a then raise exception 'Reserva ou repetição'; end if;
 begin perform public.wv_pausas('bloquear',b); raise exception 'Preparo sobreposto';
 exception when exclusion_violation then null; end;
 b:=b||'{"start":585}';
 if public.wv_pausas('bloquear',b)#>'{blocks,0}' is distinct from b then raise exception 'Pausa'; end if;
 edicao:=r||jsonb_build_object('version',a#>>'{bookings,1,version}');
 foreach situacao in array array['iniciado','concluido','falta'] loop
   begin
     perform public.wv_agenda('alterar',edicao||jsonb_build_object('status',situacao,'paid',situacao='concluido'));
     raise exception 'Antecipou %',situacao;
   exception when check_violation then null; end;
 end loop;
 -- Mesmo com a data de hoje, deve recusar a antecipação antes de tentar uma remarcação.
 if (now() at time zone 'America/Sao_Paulo')::time < time '23:59' then
   begin
     perform public.wv_agenda('alterar',edicao||jsonb_build_object('date',hoje,'time','23:59','status','iniciado'));
     raise exception 'Antecipou atendimento no mesmo dia';
   exception when check_violation then null; end;
 end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000007',true);
 if public.wv_agenda('ler','{}') is distinct from '{"bookings":[]}'::jsonb or
    public.wv_pausas('ler','{}') is distinct from '{"blocks":[]}'::jsonb then raise exception 'Outra unidade'; end if;
 begin perform public.wv_agenda('criar',r||jsonb_build_object('service','10000000-0000-4000-8000-000000000009','id',gen_random_uuid()));
   raise exception 'Cliente de outra unidade';
 exception when foreign_key_violation then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 if public.wv_agenda('ler','{}') is distinct from '{"bookings":[]}'::jsonb or
    public.wv_pausas('ler','{}') is distinct from '{"blocks":[]}'::jsonb then raise exception 'Dono viu outro profissional'; end if;
 perform public.wv_pausas('desbloquear',jsonb_build_object('id',b->'id'));
 begin perform public.wv_agenda('alterar',edicao); raise exception 'Alterou outro profissional';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 if public.wv_pausas('ler','{}')#>'{blocks,0}' is distinct from b then raise exception 'Pausa de terceiro'; end if;
 if public.wv_pausas('desbloquear',jsonb_build_object('id',b->'id')) is distinct from '{"blocks":[]}'::jsonb
 then raise exception 'Desbloqueio'; end if;
 perform public.wv_agenda('alterar',edicao||'{"time":"11:00"}');
 begin perform public.wv_agenda('alterar',edicao); raise exception 'Versão desatualizada';
 exception when serialization_failure then null; end;
 historica:=(a#>'{bookings,0}')-array['name','price','min','prep','receivedDate','priorVisit'];
 a:=public.wv_agenda('alterar',historica||'{"status":"concluido","paid":true}');
 if a#>>'{bookings,0,receivedDate}' is distinct from hoje::text or a#>>'{bookings,0,paid}' is distinct from 'true'
 then raise exception 'Recebimento'; end if;
 a:=public.wv_agenda('alterar',historica||jsonb_build_object('version',a#>>'{bookings,0,version}'));
 if a#>>'{bookings,0,paid}' is distinct from 'false' then raise exception 'Estorno'; end if;
 raise notice 'OK | Agenda, pausas, isolamento, horário, preparo, versão, pagamento e estorno';
end $$;
reset role;
set local timezone='America/Sao_Paulo';
alter table public.reservas disable trigger reservar;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,preco,duracao,preparo,periodo)
 select c.loja_id,c.cadastrado_por,c.id,s.id,t,4590,40,5,tstzrange(t,t+interval '45 minutes')
 from public.clientes c join public.servicos s using(loja_id)
 cross join generate_series(current_date-60+time '10:00',current_date-60+time '10:00'+interval '202 hours',interval '1 hour') t
 where c.id='10000000-0000-4000-8000-000000000005';
alter table public.reservas enable trigger reservar;
set local role authenticated;
do $$
declare
 pagina jsonb;
 todos jsonb:='[]';
 cursor_id text;
begin
 for i in 1..3 loop
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  pagina:=public.wv_agenda('ler',case when cursor_id is null then '{}'::jsonb else jsonb_build_object('after',cursor_id) end);
  if jsonb_array_length(pagina->'bookings') is distinct from (case i when 3 then 5 else 100 end)
   then raise exception 'Tamanho incorreto na página % da agenda',i; end if;
  todos:=todos||(pagina->'bookings');
  cursor_id:=pagina->>'next';
  if (i<3)<>(cursor_id is not null) then raise exception 'Continuação incorreta'; end if;
  if cursor_id is not null then
   if i=1 and (pagina->>'lote' is distinct from '500' or
      jsonb_array_length(public.wv_agenda('ler_lote',jsonb_build_object('after',cursor_id))->'bookings')<>105)
   then raise exception 'Continuação em lote incompleta'; end if;
   perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
   if public.wv_agenda('ler',jsonb_build_object('after',cursor_id)) is distinct from '{"bookings":[]}'::jsonb
    then raise exception 'Cursor revelou agenda de outro profissional'; end if;
  end if;
 end loop;
 if (select count(distinct value->>'id') from jsonb_array_elements(todos))<>205 then raise exception 'Reservas ausentes ou repetidas'; end if;
 begin perform public.wv_agenda('ler_lote','{}');raise exception 'Lote sem continuação';
 exception when check_violation then null;end;
 begin perform public.wv_agenda('ler_lote',jsonb_build_object('after',gen_random_uuid(),'limit',50000));raise exception 'Tamanho livre aceito';
 exception when check_violation then null;end;
 begin perform public.wv_agenda('ler','{"after":"invalido"}'); raise exception 'Cursor inválido aceito';
 exception when check_violation then null; end;
 raise notice 'OK | 205 reservas em três páginas sem repetição e cursor isolado por perfil';
end $$;
rollback;
