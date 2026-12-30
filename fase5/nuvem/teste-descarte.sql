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
insert into public.servicos(id,loja_id,nome,preco,duracao)
 values(md5('serv-c')::uuid,md5('unidade-c1')::uuid,'Corte',3000,30);
alter table public.reservas disable trigger reservar;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
 values(md5('unidade-c1')::uuid,md5('prof-c2')::uuid,md5('ficha-c3')::uuid,md5('serv-c')::uuid,
 now()-interval '1 day','concluido',3000,30,0,tstzrange(now()-interval '1 day',now()-interval '23 hours 30 minutes'));
alter table public.reservas enable trigger reservar;
do $$
declare
 unidade uuid:=md5('unidade-c1')::uuid;
 ficha uuid:=md5('ficha-c3')::uuid;
 pedido uuid;
 visita uuid;
begin
 perform set_config('request.jwt.claim.sub',md5('conta-c3')::uuid::text,true);
 pedido:=public.wv_solicitar_privacidade('exclusao');
 if has_function_privilege('authenticated','wv_interno.descartar_ficha(uuid,uuid,uuid)','execute')
 or has_function_privilege('anon','wv_interno.descartar_ficha(uuid,uuid,uuid)','execute')
 then raise exception 'Exclusão disponível ao app';end if;
 begin perform wv_interno.descartar_ficha(unidade,ficha,pedido);raise exception 'Recebimento pendente';
 exception when check_violation then null;end;
 select id into strict visita from public.reservas where cliente_id=ficha;
 insert into public.recebimentos(reserva_id) values(visita);
 begin perform wv_interno.descartar_ficha(md5('unidade-c2')::uuid,ficha,pedido);raise exception 'Outra loja';
 exception when insufficient_privilege then null;end;
 begin perform wv_interno.descartar_ficha(unidade,ficha,gen_random_uuid());raise exception 'Protocolo desconhecido';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
  values(unidade,md5('prof-c2')::uuid,ficha,md5('serv-c')::uuid,(wv_interno.agora_loja()::date+2+time '10:00') at time zone 'America/Sao_Paulo');
  begin perform wv_interno.descartar_ficha(unidade,ficha,pedido);raise exception 'Reserva pendente';
  exception when check_violation then null;end;
  raise sqlstate 'P0086';
 exception when sqlstate 'P0086' then null;end;
 perform wv_interno.descartar_ficha(unidade,ficha,pedido);
 if not exists(select from public.clientes where id=ficha and email is null and telefone is null and nome='Cadastro removido'
  and usuario_id is null and cadastrado_por is null)
 or not exists(select from public.reservas r join public.recebimentos p on r.id=p.reserva_id where r.id=visita and r.preco=3000)
 then raise exception 'Descarte ou histórico inválido';end if;
 begin perform wv_interno.perfil_cliente();raise exception 'Acesso mantido';
 exception when insufficient_privilege then null;end;
 begin update public.clientes set nome='Outro' where id=ficha;raise exception 'Reativação';
 exception when check_violation then null;end;
 begin update public.reservas set status='agendado' where id=visita;raise exception 'Reserva reaberta';
 exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub',md5('conta-c1')::uuid::text,true);
 if public.wv_clientes('ler','{}')::text like '%'||ficha::text||'%' then raise exception 'Ficha ainda listada';end if;
end $$;
rollback;
