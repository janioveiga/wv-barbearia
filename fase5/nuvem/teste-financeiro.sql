-- Apenas em banco temporário com auth simulada.
begin;
insert into auth.users(id,email_confirmed_at) values
 ('20000000-0000-4000-8000-000000000001',now()),
 ('20000000-0000-4000-8000-000000000002',now()),
 ('20000000-0000-4000-8000-000000000003',now()),
 ('20000000-0000-4000-8000-000000000004',null),
 ('20000000-0000-4000-8000-000000000005',now());
insert into public.lojas(id,nome) values
 ('20000000-0000-4000-8000-000000000011','Primeira'),
 ('20000000-0000-4000-8000-000000000012','Segunda');
insert into public.profissionais(usuario_id,loja_id,nome,dono) values
 ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000011','Dono',true),
 ('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000011','Barbeiro',false),
 ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000012','Outro',true),
 ('20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000011','Pendente',true);
insert into public.despesas(loja_id,categoria,descricao,valor,data)
 select '20000000-0000-4000-8000-000000000011','Produtos','Arquivo',100,
   (now() at time zone 'America/Sao_Paulo')::date-dias from (values (119),(120),(-1)) t(dias);
set local role authenticated;
do $$
declare
 hoje date := (now() at time zone 'America/Sao_Paulo')::date;
 despesa jsonb := jsonb_build_object('id','20000000-0000-4000-8000-000000000021',
   'item','Gel','category','Produtos','amount',12.34,'date',hoje);
 estado jsonb;
 caso record;
 usuario text;
begin
 if has_function_privilege('anon','public.wv_estado(text,jsonb)','execute')
    or has_function_privilege('anon','wv_interno.piloto_estado(text,jsonb)','execute')
    or has_any_column_privilege('authenticated','public.lojas','select,update')
    or has_any_column_privilege('authenticated','public.despesas','select,insert,update')
    or has_any_column_privilege('authenticated','public.metas','select,insert,update')
 then raise exception 'Permissões financeiras excessivas'; end if;

 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
 estado:=public.wv_estado('ler','{}');
 if estado->>'open' is distinct from 'false' or (estado->>'goal')::numeric is distinct from 12000
    or jsonb_array_length(estado->'expenses') is distinct from 1
    or estado#>>'{expenses,0,date}' is distinct from (hoje-119)::text
 then raise exception 'Padrões ou intervalo incorretos'; end if;
 perform public.wv_estado('loja','{"open":true}');
 perform public.wv_estado('meta','{"goal":3500.17}');
 perform public.wv_estado('despesas',despesa);
 estado:=public.wv_estado('despesas',despesa);
 if estado is distinct from public.wv_estado('ler',null)
    or estado->>'open' is distinct from 'true' or (estado->>'goal')::numeric is distinct from 3500.17
    or jsonb_array_length(estado->'expenses') is distinct from 2
    or estado#>'{expenses,0}' is distinct from despesa
 then raise exception 'Persistência, formato ou repetição incorreta'; end if;

 for caso in select * from (values
   ('ler','{"unidade":"outra"}'::jsonb),('outra','{}'),('loja','{"open":"true"}'),
   ('meta','{"goal":0}'),('meta','{"goal":10000000}'),('meta','{"goal":"99"}'),
   ('despesas',despesa||'{"amount":0.001}'),('despesas',despesa||'{"category":"Outra"}'),
   ('despesas',despesa||'{"id":"x"}'),('despesas',despesa||'{"item":" "}'),
   ('despesas',despesa||'{"date":"2026-02-30"}'),
   ('despesas',despesa||jsonb_build_object('date',hoje-66)),
   ('despesas',despesa||jsonb_build_object('date',hoje+1))
 ) t(acao,dados) loop
  begin
   perform public.wv_estado(caso.acao,caso.dados);
   raise exception 'Entrada indevida aceita para %',caso.acao;
  exception when invalid_parameter_value then null;
  end;
 end loop;
 begin
  perform public.wv_estado('despesas',despesa||'{"amount":99}');
  raise exception 'Reutilização conflitante aceita';
 exception when unique_violation then null;
 end;

 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
 if public.wv_estado('ler','{}') is distinct from '{"open":true,"goal":null,"expenses":[]}'::jsonb
 then raise exception 'Leitura indevida pelo barbeiro'; end if;
 for caso in select * from (values ('meta','{"goal":1}'::jsonb),('loja','{"open":false}'),
   ('despesas',despesa)) t(acao,dados) loop
  begin
   perform public.wv_estado(caso.acao,caso.dados);
   raise exception 'Barbeiro autorizado para %',caso.acao;
  exception when insufficient_privilege then null;
  end;
 end loop;
 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
 if public.wv_estado('ler','{}') is distinct from '{"open":false,"goal":12000,"expenses":[]}'::jsonb
 then raise exception 'Mistura de unidades'; end if;
 begin
  perform public.wv_estado('despesas',despesa);
  raise exception 'Colisão de UUID entre unidades ignorada';
 exception when unique_violation then null;
 end;
 foreach usuario in array array['20000000-0000-4000-8000-000000000004',
                                '20000000-0000-4000-8000-000000000005',''] loop
  perform set_config('request.jwt.claim.sub',usuario,true);
  begin
   perform public.wv_estado('ler','{}');
   raise exception 'Acesso sem perfil confirmado';
  exception when insufficient_privilege then null;
  end;
 end loop;
 raise notice 'OK | Funcionamento, meta, despesas, histórico, validação, repetição, perfis e isolamento';
end $$;
rollback;
