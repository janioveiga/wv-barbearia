-- Somente no PostgreSQL de teste, com identidades fictícias.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('10000000-0000-4000-8000-00000000000'||n)::uuid,
       case n when 4 then '  ANDRE@EXAMPLE.ORG ' when 5 then 'andre@example.org'
         else 'teste'||n||'@example.org' end, case when n not in (3,5) then now() end
from generate_series(1,7) n;
insert into public.lojas(id,nome) values
 ('20000000-0000-4000-8000-000000000001','WV'),
 ('20000000-0000-4000-8000-000000000002','Outra');
insert into public.profissionais(loja_id,usuario_id,nome,dono)
select '20000000-0000-4000-8000-000000000001',id,'Equipe',right(id::text,1)<>'2'
from auth.users where id::text like '10000000-0000-4000-8000-00000000000_' and right(id::text,1) in ('1','2','3');
insert into public.clientes(id,loja_id,nome,email,telefone,usuario_id)
select ('30000000-0000-4000-8000-00000000000'||n)::uuid,
 ('20000000-0000-4000-8000-00000000000'||case when n=2 then 2 else 1 end)::uuid,
 'André',case n when 3 then null when 4 then 'teste7@example.org' when 5 then 'outro@example.org'
 else 'andre@example.org' end,case when n=3 then '+5538999999999' end,
 case when n=5 then '10000000-0000-4000-8000-000000000007'::uuid end
from generate_series(1,5) n;
set local role authenticated;
do $$
declare
 conta constant text:='10000000-0000-4000-8000-00000000000';
 pessoa constant text:='30000000-0000-4000-8000-00000000000';
 alvo constant uuid:=(pessoa||1)::uuid;
 primeiro jsonb;
 segundo jsonb;
begin
 for n in 2..3 loop
   perform set_config('request.jwt.claim.sub',conta||n,true);
   begin perform public.wv_convite(alvo); raise exception 'Sem permissão para convidar';
   exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',conta||1,true);
 for n in 2..5 loop
   if n=4 then continue; end if;
   begin perform public.wv_convite((pessoa||n)::uuid); raise exception 'Cadastro inelegível %',n;
   exception when insufficient_privilege then null; end;
 end loop;
 primeiro:=public.wv_convite(alvo);
 segundo:=public.wv_convite(alvo);
 if segundo is null or (segundo-'code') is distinct from '{"minutes":15}'::jsonb
    or segundo->>'code' is null or segundo=primeiro then raise exception 'Contrato do convite'; end if;
 perform set_config('wv.codigo',segundo->>'code',true);
 perform set_config('wv.outro',public.wv_convite((pessoa||4)::uuid)->>'code',true);
 perform set_config('request.jwt.claim.sub',conta||7,true);
 begin perform public.wv_aceitar_convite(current_setting('wv.outro')::uuid); raise exception 'Já vinculado';
 exception when insufficient_privilege then null; end;
 for n in 5..6 loop
   perform set_config('request.jwt.claim.sub',conta||n,true);
   begin perform public.wv_aceitar_convite((segundo->>'code')::uuid); raise exception 'E-mail inválido';
   exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',conta||4,true);
 begin perform public.wv_aceitar_convite((primeiro->>'code')::uuid); raise exception 'Convite substituído';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
begin
 if has_function_privilege('anon','public.wv_convite(uuid)','EXECUTE')
    or has_function_privilege('anon','public.wv_aceitar_convite(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.vincular_cliente(uuid)','EXECUTE')
    or has_table_privilege('authenticated','wv_interno.convites','INSERT,UPDATE,DELETE,SELECT')
    or has_table_privilege('authenticated','wv_interno.eventos_vinculo','INSERT,UPDATE,DELETE,SELECT')
 then raise exception 'Permissões excessivas'; end if;
 if not exists(select from wv_interno.convites where resumo=sha256(uuid_send(current_setting('wv.codigo')::uuid))
    and expira_em between now()+interval '15 minutes' and clock_timestamp()+interval '15 minutes')
 then raise exception 'Prazo incorreto'; end if;
end $$;

-- A troca de e-mail invalida o convite mesmo voltando ao endereço original.
update public.clientes set email='novo@example.org' where id='30000000-0000-4000-8000-000000000001';
update public.clientes set email='andre@example.org' where id='30000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 begin perform public.wv_aceitar_convite(current_setting('wv.codigo')::uuid); raise exception 'Convite após mudança de e-mail';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 perform set_config('wv.codigo',public.wv_convite('30000000-0000-4000-8000-000000000001')->>'code',true);
end $$;
reset role;
update wv_interno.convites set expira_em=now()-interval '1 second';
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 begin perform public.wv_aceitar_convite(current_setting('wv.codigo')::uuid); raise exception 'Convite expirado';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 perform set_config('wv.codigo',public.wv_convite('30000000-0000-4000-8000-000000000001')->>'code',true);
end $$;
reset role;
update public.profissionais set dono=false where usuario_id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 begin perform public.wv_aceitar_convite(current_setting('wv.codigo')::uuid); raise exception 'Emissor sem acesso';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profissionais set dono=true where usuario_id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare
 resposta jsonb;
begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 perform set_config('wv.codigo',public.wv_convite('30000000-0000-4000-8000-000000000001')->>'code',true);
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 resposta:=public.wv_aceitar_convite(current_setting('wv.codigo')::uuid);
 if resposta is distinct from '{"linked":true}'::jsonb
    or (public.wv_autoatendimento('catalogo')->>'name') is distinct from 'WV'
 then raise exception 'Vínculo não confirmado'; end if;
 begin perform public.wv_aceitar_convite(current_setting('wv.codigo')::uuid); raise exception 'Reutilizou código';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if exists(select from wv_interno.convites where cliente_id='30000000-0000-4000-8000-000000000001')
    or not exists(select from wv_interno.eventos_vinculo where acao='vinculo'
       and cliente_id='30000000-0000-4000-8000-000000000001' and autor='10000000-0000-4000-8000-000000000004')
    or (select count(*) from wv_interno.eventos_vinculo where acao='vinculo')<>1
 then raise exception 'Consumo ou registro incorreto'; end if;
 raise notice 'OK | Convites, isolamento, confirmação, expiração, substituição, acesso revogado, vínculo único e histórico';
end $$;
rollback;
