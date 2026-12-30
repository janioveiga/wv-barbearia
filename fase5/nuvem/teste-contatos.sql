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

set local role authenticated;
do $$
declare
 r jsonb;
 instante bigint:=floor(extract(epoch from clock_timestamp()));
 regra jsonb;
 arg jsonb;
 ficha jsonb:=jsonb_build_object('nome','Cliente atualizado','contato','outra@example.org');
begin
 if has_function_privilege('anon','public.wv_meus_dados(text,jsonb)','execute')
   or has_function_privilege('anon','public.wv_corrigir_ficha(jsonb)','execute')
   or has_table_privilege('authenticated','wv_interno.eventos_contato','select,insert,update,delete')
 then raise exception 'Permissões excessivas';end if;
 perform set_config('request.jwt.claim.sub',md5('conta-c6')::uuid::text,true);
 begin perform public.wv_meus_dados('ler','{}');raise exception 'Cliente sem confirmação';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',md5('conta-c3')::uuid::text,true);
 if public.wv_meus_dados('ler','{}') is distinct from '{"nome":"Ana","email":"conta3@example.org","telefone":null}'::jsonb
 then raise exception 'Leitura do perfil';end if;
 begin perform public.wv_meus_dados('nome',jsonb_build_object('nome','Outra','id',md5('ficha-c2')));
 raise exception 'Aceitou ID de terceiro';exception when invalid_parameter_value then null;end;
 begin perform public.wv_meus_dados('nome','{"nome":"  "}');raise exception 'Nome vazio';
 exception when invalid_parameter_value then null;end;
 if public.wv_meus_dados('nome','{"nome":"  Ana   Maria "}') ->> 'nome' is distinct from 'Ana Maria'
 then raise exception 'Nome não atualizado';end if;
 begin perform public.wv_meus_dados('validar_email','{"email":"CONTA4@example.org"}');raise exception 'Duplicidade de e-mail';
 exception when unique_violation then null;end;
 begin perform public.wv_meus_dados('sincronizar_email','{"email":"falso@example.org"}');raise exception 'E-mail fornecido pelo navegador';
 exception when invalid_parameter_value then null;end;
 perform public.wv_meus_dados('validar_email','{"email":"nova@example.org"}');
 if public.wv_meus_dados('sincronizar_email','{}')->>'email' is distinct from 'conta3@example.org'
 then raise exception 'Alteração sem confirmação';end if;
 for regra in select value from jsonb_array_elements(jsonb_build_array('{}'::jsonb,
    jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','otp','timestamp',instante))),
    jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',instante-301))),
    jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',instante+3600)))))
 loop
  perform set_config('request.jwt.claims',regra::text,true);
  begin perform public.wv_meus_dados('telefone','{"telefone":"38999999021"}');raise exception 'Aceitou sessão sem senha recente';
  exception when insufficient_privilege then null;end;
 end loop;
 perform set_config('request.jwt.claims',jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',instante)))::text,true);
 begin perform public.wv_meus_dados('telefone','{"telefone":"(38) 99999-9020"}');raise exception 'Duplicidade de telefone';
 exception when unique_violation then null;end;
 begin perform public.wv_meus_dados('telefone','{"telefone":"12345"}');raise exception 'Telefone inválido';
 exception when invalid_parameter_value then null;end;
 r:=public.wv_meus_dados('telefone','{"telefone":"(38) 99999-9021"}');
 if r->>'telefone' is distinct from '+5538999999021' then raise exception 'Telefone não atualizado';end if;
 arg:=ficha||jsonb_build_object('id',md5('ficha-c2')::uuid);
 begin perform public.wv_corrigir_ficha(arg);raise exception 'Cliente editou uma ficha de balcão';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',md5('conta-c2')::uuid::text,true);
 begin perform public.wv_corrigir_ficha(ficha||jsonb_build_object('id',md5('ficha-c1')::uuid));
 raise exception 'Barbeiro alterou ficha sem relação';exception when insufficient_privilege then null;end;
 begin perform public.wv_corrigir_ficha(arg||'{"contato":"38999999021"}');raise exception 'Duplicidade na equipe';
 exception when unique_violation then null;end;
 if public.wv_corrigir_ficha(arg) is distinct from '{"ok":true}'::jsonb then raise exception 'Edição de balcão';end if;
 perform set_config('request.jwt.claim.sub',md5('conta-c1')::uuid::text,true);
 begin perform public.wv_corrigir_ficha(ficha||jsonb_build_object('id',md5('ficha-c3')::uuid));
 raise exception 'Dono alterou ficha vinculada';exception when insufficient_privilege then null;end;
 begin perform public.wv_corrigir_ficha(ficha||jsonb_build_object('id',md5('ficha-c5')::uuid));
 raise exception 'Dono alterou ficha de outra loja';exception when insufficient_privilege then null;end;
 perform public.wv_convite(md5('ficha-c2')::uuid);
 perform public.wv_corrigir_ficha(arg||'{"contato":"(38) 99999-9000"}');
end $$;
reset role;
-- Simular a confirmação concluída pelo serviço de identidade.
update auth.users set email='nova@example.org',email_confirmed_at=now() where id=md5('conta-c3')::uuid;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub',md5('conta-c3')::uuid::text,true);
 if public.wv_meus_dados('sincronizar_email','{}')->>'email' is distinct from 'nova@example.org'
 then raise exception 'E-mail confirmado não sincronizado';end if;
 perform public.wv_meus_dados('sincronizar_email','{}');
end $$;
reset role;
do $$
begin
 if exists(select from wv_interno.convites where cliente_id=md5('ficha-c2')::uuid)
  or not exists(select from public.clientes where id=md5('ficha-c2')::uuid and telefone='+5538999999000' and email is null)
  or not exists(select from public.reservas r join public.clientes c on c.id=r.cliente_id
   where c.usuario_id=md5('conta-c3')::uuid and c.email='nova@example.org' and r.status='concluido')
  or (select count(*) from wv_interno.eventos_contato where loja_id=md5('unidade-c1')::uuid)<>5
 then raise exception 'Histórico, convite ou auditoria incorretos';end if;
 raise notice 'OK | Dados próprios, senha recente, troca confirmada, balcão, duplicidade, histórico, isolamento, auditoria e convite';
end $$;
rollback;
