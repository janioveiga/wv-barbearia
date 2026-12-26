begin;
insert into auth.users(id,email_confirmed_at) values ('00000000-0000-4000-8000-000000000127',now());
insert into public.lojas(id,nome) values ('00000000-0000-4000-8000-000000000128','Teste');
insert into public.profissionais(usuario_id,loja_id,nome,dono) values
 ('00000000-0000-4000-8000-000000000127','00000000-0000-4000-8000-000000000128','Teste',true);
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000127';
set local request.jwt.claims='{"aal":"aal1"}';
set local role authenticated;
do $$ begin
 if public.wv_meu_perfil() is null then raise exception 'Bloqueou primeiro acesso'; end if;
end $$;
reset role;
insert into auth.mfa_factors(user_id,status) values ('00000000-0000-4000-8000-000000000127','verified');
set local role authenticated;
do $$ begin
 if public.wv_meu_perfil() is not null then raise exception 'Segundo fator ignorado'; end if;
 begin perform public.wv_estado('ler','{}'); raise exception 'Dados acessíveis sem segundo fator';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 if public.wv_meu_perfil() is null then raise exception 'Bloqueou a sessão confirmada'; end if;
 raise notice 'OK | Primeiro acesso, proteção após ativação e níveis de sessão';
end $$;
rollback;
