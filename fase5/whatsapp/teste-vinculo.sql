-- Somente na base descartável com auth simulada. Nenhum número é contatado.
begin;
insert into auth.users(id,email,email_confirmed_at)
 select md5('wv-wa-u'||i)::uuid,'teste'||i||'@example.invalid',now() from generate_series(1,4) i;
insert into public.lojas(id,nome) select md5('wv-wa-l'||i)::uuid,'Teste' from generate_series(1,2) i;
insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 select md5('wv-wa-p'||i)::uuid,md5('wv-wa-l'||i)::uuid,md5('wv-wa-u'||i)::uuid,'Teste',false
 from generate_series(1,2) i;
do $$
declare
 me uuid:=md5('wv-wa-u1')::uuid;
 outro uuid:=md5('wv-wa-u2')::uuid;
 prof uuid:=md5('wv-wa-p1')::uuid;
 tel text:='5538999990188';
 dados jsonb:=jsonb_build_object('telefone',tel);
 estado jsonb;
 codigo text;
 errado text;
begin
 if has_function_privilege('anon','public.wv_meu_whatsapp(text,jsonb)','execute')
 or not has_function_privilege('authenticated','public.wv_meu_whatsapp(text,jsonb)','execute')
 or has_function_privilege('authenticated','wv_interno.confirmar_whatsapp(text,text)','execute')
 or has_function_privilege('authenticated','public.wv_confirmar_whatsapp(text,text)','execute')
 or has_function_privilege('anon','public.wv_confirmar_whatsapp(text,text)','execute')
 or not has_function_privilege('service_role','public.wv_confirmar_whatsapp(text,text)','execute')
 or has_table_privilege('authenticated','wv_interno.desafios_whatsapp','select,insert,delete,update')
 then raise exception 'Permissões incorretas';end if;
 perform set_config('request.jwt.claim.sub',me::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.wv_meu_whatsapp('iniciar',dados);raise exception 'Sem segundo fator';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform set_config('request.jwt.claim.sub',md5('wv-wa-u3')::uuid::text,true);
 begin perform public.wv_meu_whatsapp('ler','{}');raise exception 'Fora da equipe';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',me::text,true);
 begin perform public.wv_meu_whatsapp('revogar',dados);raise exception 'Alvo externo';
 exception when invalid_parameter_value then null;end;
 begin perform public.wv_meu_whatsapp('iniciar','{"telefone":"123"}');raise exception 'Formato';
 exception when invalid_parameter_value then null;end;
 estado:=public.wv_meu_whatsapp('iniciar',dados);
 codigo:=estado->>'codigo';
 if codigo is null or codigo!~'^[0-9]{8}$' or estado-'codigo'<>'{"ativo":false,"final":null,"pendente":true}'::jsonb
 or public.wv_meu_whatsapp('ler','{}') is distinct from estado-'codigo'
 then raise exception 'Código ou privacidade';end if;
 perform set_config('request.jwt.claim.sub',outro::text,true);
 begin perform public.wv_meu_whatsapp('iniciar',dados);raise exception 'Tomou o desafio de outro profissional';
 exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub',me::text,true);
 if public.wv_confirmar_whatsapp(tel,null) or public.wv_confirmar_whatsapp(null,codigo)
 then raise exception 'Parâmetro ausente';end if;
 if public.wv_confirmar_whatsapp('5538999990100',codigo) then raise exception 'Outro remetente';end if;
 perform public.wv_meu_whatsapp('cancelar','{}');
 if public.wv_confirmar_whatsapp(tel,codigo) then raise exception 'Cancelamento';end if;
 begin perform public.wv_meu_whatsapp('iniciar',dados);raise exception 'Reenvio imediato';
 exception when check_violation then null;end;
 update wv_interno.desafios_whatsapp set criado_em=now()-interval '2 minutes' where profissional_id=prof;
 codigo:=public.wv_meu_whatsapp('iniciar',dados)->>'codigo';
 errado:=case when codigo='00000000' then '11111111' else '00000000' end;
 for i in 1..5 loop
  if public.wv_confirmar_whatsapp(tel,errado) then raise exception 'Código incorreto';end if;
 end loop;
 if public.wv_confirmar_whatsapp(tel,codigo) then raise exception 'Tentativas excedidas'; end if;
 update wv_interno.desafios_whatsapp set criado_em=now()-interval '2 minutes' where profissional_id=prof;
 codigo:=public.wv_meu_whatsapp('iniciar',dados)->>'codigo';
 update wv_interno.desafios_whatsapp set criado_em=now()-interval '6 minutes' where profissional_id=prof;
 if public.wv_confirmar_whatsapp(tel,codigo) then raise exception 'Código vencido';end if;
 codigo:=public.wv_meu_whatsapp('iniciar',dados)->>'codigo';
 if public.wv_confirmar_whatsapp(tel,codigo) is not true or public.wv_confirmar_whatsapp(tel,codigo)
 then raise exception 'Confirmação única'; end if;
 if public.wv_meu_whatsapp('ler','{}') is distinct from '{"ativo":true,"final":"0188","pendente":false}'::jsonb
 then raise exception 'Estado ativo';end if;
 perform public.wv_meu_whatsapp('cancelar','{}');
 if not (public.wv_meu_whatsapp('ler','{}')->>'ativo')::boolean then raise exception 'Cancelar revogou acesso ativo';end if;
 if exists(select from wv_interno.desafios_whatsapp where profissional_id=prof
    and (resumo is not null or destino is not null or sal is not null))
 then raise exception 'Dados do desafio consumido ainda presentes';end if;
 perform set_config('request.jwt.claim.sub',outro::text,true);
 begin perform public.wv_meu_whatsapp('iniciar',dados);raise exception 'Número já vinculado';
 exception when check_violation then null;end;
 perform public.wv_meu_whatsapp('revogar','{}');
 perform set_config('request.jwt.claim.sub',me::text,true);
 if not (public.wv_meu_whatsapp('ler','{}')->>'ativo')::boolean then raise exception 'Revogação externa';end if;
 perform public.wv_meu_whatsapp('revogar','{}');
 if exists(select from wv_interno.numeros_equipe where telefone=tel) then raise exception 'Revogação';end if;
 update wv_interno.desafios_whatsapp set criado_em=now()-interval '2 minutes' where profissional_id=prof;
 codigo:=public.wv_meu_whatsapp('iniciar',dados)->>'codigo';
 if not public.wv_confirmar_whatsapp(tel,codigo) then raise exception 'Segundo vínculo';end if;
 update public.profissionais set usuario_id=md5('wv-wa-u4')::uuid where id=prof;
 if exists(select from wv_interno.numeros_equipe where telefone=tel)
 or exists(select from wv_interno.desafios_whatsapp where profissional_id=prof)
 then raise exception 'Troca de profissional';end if;
 perform set_config('request.jwt.claim.sub',md5('wv-wa-u4')::uuid::text,true);
 codigo:=public.wv_meu_whatsapp('iniciar',dados)->>'codigo';
 update public.profissionais set usuario_id=null where id=prof;
 if exists(select from public.profissionais where id=prof and usuario_id is not null) then raise exception 'Usuário não removido';end if;
 if public.wv_confirmar_whatsapp(tel,codigo) then raise exception 'Remoção durante vínculo';end if;
 if (select count(*) from wv_interno.auditoria where origem='numeros_equipe' and registro=prof and acao='INSERT')<>2
 or (select count(*) from wv_interno.auditoria where origem='numeros_equipe' and registro=prof and acao='DELETE')<>2
 or exists(select from wv_interno.auditoria a where origem='numeros_equipe' and a::text like '%'||tel||'%')
 then raise exception 'Auditoria do vínculo';end if;
end $$;
rollback;
