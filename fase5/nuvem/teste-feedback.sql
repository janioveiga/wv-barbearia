begin;
insert into auth.users(id,email_confirmed_at)
 select md5(i::text)::uuid, now() from generate_series(1,4) i;
insert into public.lojas(id,nome) values(md5('A')::uuid,'A'),(md5('B')::uuid,'B');
insert into public.profissionais(usuario_id,loja_id,nome,dono)
 select md5(i::text)::uuid,md5(case when i=3 then 'B' else 'A' end)::uuid,'Pessoa',i<>2 from generate_series(1,3) i;
insert into public.clientes(id,loja_id,nome,email) values
 ('00000000-0000-4000-8000-000000000001',md5('A')::uuid,'Ana','ana@example.com'),
 ('00000000-0000-4000-8000-000000000002',md5('B')::uuid,'Bob','bob@example.com');
set local role anon;
do $$ begin
 begin perform public.wv_feedback('ler','{}'); raise exception 'Anônimo leu';
 exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"aal":"aal1"}';
do $$
declare
 r jsonb;
 d jsonb;
 i integer;
begin
 perform set_config('request.jwt.claim.sub',md5('1'),true);
 begin perform public.wv_feedback('ler','{}'); raise exception 'Dono sem segundo fator leu';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 foreach i in array array[2,4] loop
  perform set_config('request.jwt.claim.sub',md5(i::text),true);
  begin perform public.wv_feedback('ler','{}'); raise exception 'Conta indevida leu';
  exception when insufficient_privilege then null; end;
  begin perform public.wv_feedback('exportar','{"individual":true,"identificado":true}'); raise exception 'Exportação indevida';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',md5('1'),true);
 begin perform 1 from wv_interno.feedback; raise exception 'Leitura direta permitida';
 exception when insufficient_privilege then null; end;
 if public.wv_feedback('ler','{}') is distinct from '{"revisao":0,"feedbacks":null}'::jsonb then raise exception 'Início incorreto'; end if;
 for d in select value from jsonb_array_elements('[
  {},null,{"revisao":0,"feedbacks":[]},{"revisao":0,"feedbacks":["  "]},{"revisao":0,"feedbacks":[1]},
  {"revisao":"0","feedbacks":["abc"]},{"revisao":0,"feedbacks":["abc"],"loja":"B"},
  {"revisao":0,"feedbacks":["1","2","3","4","5","6","7","8","9","10","11"]}
 ]') union all select jsonb_build_object('revisao',0,'feedbacks',jsonb_build_array(repeat('a',601))) loop
  begin perform public.wv_feedback('salvar',d); raise exception 'Entrada inválida aceita';
  exception when invalid_parameter_value then null; end;
 end loop;
 r:=public.wv_feedback('salvar','{"revisao":0,"feedbacks":["Texto privado"]}');
 if r is distinct from '{"revisao":1,"feedbacks":["Texto privado"]}'::jsonb then raise exception 'Falha ao salvar'; end if;
 begin perform public.wv_feedback('salvar','{"revisao":0,"feedbacks":["Paralelo"]}'); raise exception 'Sobrescreveu revisão';
 exception when serialization_failure then null; end;
 begin perform public.wv_feedback('restaurar','{"revisao":0}'); raise exception 'Apagou revisão';
 exception when serialization_failure then null; end;
 begin perform public.wv_feedback('exportar','{"individual":true,"identificado":"sim"}'); raise exception 'Parâmetro inválido';
 exception when invalid_parameter_value then null; end;
 begin perform public.wv_feedback('exportar','{"individual":true,"identificado":true}'); raise exception 'Cliente ausente';
 exception when invalid_parameter_value then null; end;
 begin perform public.wv_feedback('exportar','{"individual":true,"identificado":true,"cliente":"00000000-0000-4000-8000-000000000002"}'); raise exception 'Cliente de outra loja';
 exception when invalid_parameter_value then null; end;
 perform public.wv_feedback('exportar','{"individual":false,"identificado":false}');
 perform public.wv_feedback('exportar','{"individual":true,"identificado":true,"cliente":"00000000-0000-4000-8000-000000000001"}');
 perform set_config('request.jwt.claim.sub',md5('3'),true);
 if public.wv_feedback('ler','{}') is distinct from '{"revisao":0,"feedbacks":null}'::jsonb then raise exception 'Vazamento de loja'; end if;
 perform set_config('request.jwt.claim.sub',md5('1'),true);
 if public.wv_feedback('ler','{}') is distinct from r then raise exception 'Divergência de leitura'; end if;
 if public.wv_feedback('restaurar','{"revisao":1}') is distinct from '{"revisao":2,"feedbacks":null}'::jsonb then raise exception 'Falha ao restaurar'; end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from wv_interno.eventos_feedback where loja_id=md5('A')::uuid)<>4
 or not exists(select from wv_interno.eventos_feedback where acao='exportar' and not individual and not identificado and autor=md5('1')::uuid)
 or exists(select from wv_interno.eventos_feedback e where to_jsonb(e)::text like '%Texto privado%') then raise exception 'Auditoria inválida'; end if;
 raise notice 'OK | Feedback, segundo fator, permissões, lojas, dados inválidos, revisão, restauração e auditoria';
end $$;
rollback;
