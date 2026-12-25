-- Em banco de teste com perfis simulados e as cinco migrações. Nada é mantido.
\set ON_ERROR_STOP on
begin;
set local timezone='America/Sao_Paulo';
create function pg_temp.turno_id(n int) returns uuid language sql immutable as $$
 select ('77111111-aaaa-4444-bbbb-'||lpad(n::text,12,'0'))::uuid
$$;
insert into public.lojas(id,nome) values(pg_temp.turno_id(1),'Teste de turnos');
insert into public.profissionais(loja_id,id,usuario_id,nome,dono)
 select pg_temp.turno_id(1),pg_temp.turno_id(n),pg_temp.turno_id(n),'Profissional de teste',n=2
 from generate_series(2,4)n;
insert into public.clientes(loja_id,id,usuario_id,nome,email)
 values(pg_temp.turno_id(1),pg_temp.turno_id(5),pg_temp.turno_id(5),'Cliente de teste','turno@example.org');
insert into public.servicos(loja_id,id,nome,duracao,preco)
 values(pg_temp.turno_id(1),pg_temp.turno_id(6),'Corte de teste',40,4500);

set local role authenticated;
do $teste$
declare
 loja uuid:=pg_temp.turno_id(1);
 dono uuid:=pg_temp.turno_id(2);
 barbeiro uuid:=pg_temp.turno_id(3);
 outro uuid:=pg_temp.turno_id(4);
 cliente uuid:=pg_temp.turno_id(5);
 servico uuid:=pg_temp.turno_id(6);
 opcoes jsonb:='{"start":485,"end":1200,"step":15,"prep":19,"lead":20,"cancel":3}';
 invalido jsonb;
 reserva jsonb:=jsonb_build_object('id',gen_random_uuid(),'client',cliente,'status','agendado',
   'paid',false,'date',current_date+8,'time','08:05');
 pausa jsonb:=jsonb_build_object('id',gen_random_uuid(),'date',current_date+8,'start',1160,'end',1180);
 v uuid;
begin
 if has_function_privilege('anon','public.wv_turno(uuid,uuid)','execute') or
    has_function_privilege('anon','public.wv_salvar_turno(uuid,uuid,jsonb)','execute') then
   raise exception 'Permissão de anônimo';
 end if;
 perform set_config('request.jwt.claim.sub',dono::text,true);
 if public.wv_turno(loja,barbeiro)::jsonb is distinct from
   '{"start":540,"end":1140,"step":10,"prep":5,"lead":0,"cancel":2}'::jsonb then
   raise exception 'Valores iniciais incorretos';
 end if;
 foreach invalido in array array['{"start":-1}'::jsonb,'{"end":1440}','{"start":1180}',
  '{"prep":121}','{"step":0}','{"step":121}','{"lead":10081}','{"cancel":169}',
  '{"cancel":null}','{"start":"485"}','{"start":485.5}','{"extra":1}'] loop
   begin
    perform public.wv_salvar_turno(loja,barbeiro,opcoes||invalido);
    raise exception 'Aceitou valor inválido %',invalido;
   exception when check_violation then null;
   end;
 end loop;
 perform public.wv_salvar_turno(loja,barbeiro,opcoes||'{"lead":10080}');
 begin
  perform wv_interno.agendar(loja,barbeiro,servico,true,reserva||jsonb_build_object('date',current_date+2));
  raise exception 'Ignorou a antecedência mínima';
 exception when check_violation then null;
 end;
 perform public.wv_salvar_turno(loja,barbeiro,opcoes);
 perform set_config('request.jwt.claim.sub',cliente::text,true);
 begin
  insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
   values(loja,barbeiro,cliente,servico,current_date+61+time '08:05');
  raise exception 'Agendou diretamente além do limite de 60 dias';
 exception when check_violation then null;
 end;
 if public.wv_turno(loja,barbeiro)::jsonb is distinct from opcoes then raise exception 'Leitura incorreta'; end if;
 begin
  perform public.wv_salvar_turno(loja,barbeiro,opcoes);
  raise exception 'Cliente alterou o turno';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub',pg_temp.turno_id(7)::text,true);
 begin
  perform public.wv_turno(loja,barbeiro);
  raise exception 'Leitura sem vínculo';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub',barbeiro::text,true);
 begin
  perform public.wv_salvar_turno(loja,outro,opcoes);
  raise exception 'Alteração de outro profissional';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.wv_salvar_turno(loja,barbeiro,opcoes||'{"lead":0}');
  raise exception 'Barbeiro alterou regra do dono';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub',dono::text,true);
 perform wv_interno.agendar(loja,barbeiro,servico,true,reserva);
 perform wv_interno.pausas(loja,barbeiro,'bloquear',pausa);
 begin
  perform wv_interno.pausas(loja,barbeiro,'bloquear',pausa||'{"end":1201}');
  raise exception 'Pausa fora do turno';
 exception when check_violation then null;
 end;
 begin
  perform wv_interno.agendar(loja,barbeiro,servico,true,
     reserva||jsonb_build_object('id',gen_random_uuid(),'time','11:00'));
  raise exception 'Aceitou fora do intervalo entre opções';
 exception when check_violation then null;
 end;
 begin
  perform wv_interno.agendar(loja,barbeiro,servico,true,
     reserva||jsonb_build_object('id',gen_random_uuid(),'time','19:05'));
  raise exception 'Preparo ultrapassou o turno';
 exception when check_violation then null;
 end;
 perform set_config('request.jwt.claim.sub',barbeiro::text,true);
 perform public.wv_salvar_turno(loja,barbeiro,opcoes||'{"start":600,"prep":4}');
 select versao into strict v from public.reservas where id=(reserva->>'id')::uuid and preparo=19;
 perform wv_interno.agendar(loja,barbeiro,servico,false,reserva||jsonb_build_object('status','iniciado','version',v));
 select versao into strict v from public.reservas where id=(reserva->>'id')::uuid and preparo=19;
 perform wv_interno.agendar(loja,barbeiro,servico,false,reserva||jsonb_build_object('time','10:15','version',v));
 select versao into strict v from public.reservas where id=(reserva->>'id')::uuid and preparo=4;
 raise notice 'OK | Turnos, vínculos, limites, preparo histórico, remarcação e pausas';
end $teste$;
rollback;
