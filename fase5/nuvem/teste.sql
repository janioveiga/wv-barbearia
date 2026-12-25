-- Somente no PostgreSQL temporário com auth simulada.
begin;
insert into auth.users(id,email_confirmed_at) values ('10000000-0000-4000-8000-000000000001',now()),('10000000-0000-4000-8000-000000000002',null);
insert into public.lojas(id,nome) values('10000000-0000-4000-8000-000000000003','Teste');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select id,id,'10000000-0000-4000-8000-000000000003','Teste',true from auth.users;
insert into public.lojas(id,nome) values('10000000-0000-4000-8000-000000000004','Segunda unidade de teste');
insert into public.profissionais(id,usuario_id,loja_id,nome)
 values('10000000-0000-4000-8000-000000000005',gen_random_uuid(),'10000000-0000-4000-8000-000000000004','Outro');
insert into public.clientes(loja_id,nome,usuario_id,email)
 values('10000000-0000-4000-8000-000000000004','Teste','10000000-0000-4000-8000-000000000001','teste@example.org');
set local role authenticated;
do $$
declare
 p jsonb;
 v jsonb;
begin
 if has_any_column_privilege('authenticated','public.clientes','insert,update,select') or
   has_any_column_privilege('authenticated','public.reservas','insert,update,select') or
   has_function_privilege('anon','public.wv_meu_perfil()','execute') or
   has_function_privilege('anon','public.wv_salvar_turno(uuid,uuid,jsonb)','execute') then
   raise exception 'Permissões excessivas'; end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 p:=public.wv_meu_perfil();
 if p->>'dono' is distinct from 'true' then raise exception 'Vínculo não reconhecido'; end if;
 begin
  perform public.wv_turno('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000005');
  raise exception 'Misturou conta de cliente de outra unidade com acesso de equipe';
 exception when insufficient_privilege then null;
 end;
 v:=public.wv_turno((p->>'unidade')::uuid,(p->>'profissional')::uuid)||'{"prep":19}'::jsonb;
 perform public.wv_salvar_turno((p->>'unidade')::uuid,(p->>'profissional')::uuid,v);
 if public.wv_turno((p->>'unidade')::uuid,(p->>'profissional')::uuid)->>'prep' is distinct from '19'
 then raise exception 'Falha de persistência';end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 if public.wv_meu_perfil() is not null then raise exception 'E-mail sem confirmação';end if;
 begin
  perform public.wv_salvar_turno((p->>'unidade')::uuid,'10000000-0000-4000-8000-000000000002',v);
  raise exception 'Escrita indevida';
 exception when insufficient_privilege then null;
 end;
 raise notice 'OK | Piloto, isolamento das unidades, perfil confirmado, gravação, leitura, permissões e e-mail pendente';
end $$;
rollback;
