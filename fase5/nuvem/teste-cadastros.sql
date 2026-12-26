-- Somente no PostgreSQL temporário com auth simulada. Nenhum dado real.
begin;
insert into auth.users(id,email_confirmed_at)
 select ('20000000-0000-4000-8000-00000000000'||i)::uuid,case when i<>4 then now() end
 from generate_series(1,5) i;
insert into public.lojas(id,nome) values
 ('21000000-0000-4000-8000-000000000001','Teste A'),
 ('21000000-0000-4000-8000-000000000002','Teste B');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select id,id,case when right(id::text,1)='3' then '21000000-0000-4000-8000-000000000002'::uuid
 else '21000000-0000-4000-8000-000000000001'::uuid end,'Teste',right(id::text,1)<>'2'
 from auth.users where id between '20000000-0000-4000-8000-000000000001' and '20000000-0000-4000-8000-000000000004';

set local role authenticated;
do $$
declare
 dono constant uuid:='20000000-0000-4000-8000-000000000001';
 barbeiro constant uuid:='20000000-0000-4000-8000-000000000002';
 loja constant uuid:='21000000-0000-4000-8000-000000000001';
 cliente constant jsonb:='{"id":"22000000-0000-4000-8000-000000000001","name":"Ana","contact":"ana@example.org"}';
 outro constant jsonb:='{"id":"22000000-0000-4000-8000-000000000002","name":"Bia","contact":"(38) 99999-1234"}';
 servico constant jsonb:='{"id":"23000000-0000-4000-8000-000000000002","name":"Corte","min":30,"price":25.99}';
 segundo constant jsonb:='{"id":"23000000-0000-4000-8000-000000000001","name":"Barba","min":10,"price":20}';
 item jsonb;
 i int;
begin
 if has_any_column_privilege('authenticated','public.clientes','insert,update,select')
 or has_any_column_privilege('authenticated','public.servicos','insert,update,select')
 or has_any_column_privilege('anon','public.clientes','insert,update,select')
 or has_any_column_privilege('anon','public.servicos','insert,update,select')
 or has_function_privilege('anon','public.wv_clientes(text,jsonb)','execute')
 or has_function_privilege('anon','public.wv_servicos(text,jsonb)','execute')
 or has_function_privilege('anon','wv_interno.cad_clientes(text,jsonb)','execute')
 or has_function_privilege('anon','wv_interno.cad_servicos(text,jsonb)','execute')
 then raise exception 'Permissão excessiva'; end if;
 -- Sem confirmação ou sem vínculo.
 for i in 4..5 loop
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-00000000000'||i,true);
  begin perform public.wv_clientes('ler','{}'); raise exception 'Leitura indevida';
   exception when insufficient_privilege then null; end;
  begin perform public.wv_servicos('criar',servico); raise exception 'Escrita indevida';
   exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',dono::text,true);
 if public.wv_clientes('ler',null) is distinct from '{"clients":[]}'::jsonb
 or public.wv_servicos('ler','{}') is distinct from '{"services":[]}'::jsonb then raise exception 'Lista inicial'; end if;
 perform public.wv_clientes('criar',cliente||'{"name":" Ana  ","contact":" ANA@Example.org "}'::jsonb);
 if public.wv_clientes('criar',cliente) is distinct from jsonb_build_object('clients',jsonb_build_array(cliente))
 then raise exception 'Normalização ou reenvio de cliente'; end if;
 for item in select value from jsonb_array_elements('[null,[],{},{"name":null},{"name":"   "},{"contact":"x@."},{"id":"abc"},{"contact":"+12125551212"},{"dono":true}]') loop
  begin perform public.wv_clientes('criar',case when jsonb_typeof(item)='object' and item<>'{}' then cliente||item else item end);
   raise exception 'Cliente inválido aceito %',item; exception when check_violation then null; end;
 end loop;
 begin perform public.wv_clientes('criar',cliente||jsonb_build_object('name',repeat('x',51))); raise exception 'Nome muito longo';
  exception when check_violation then null; end;
 begin perform public.wv_clientes('ler','{"dono":true}'); raise exception 'Perfil indicado pelo cliente';
  exception when check_violation then null; end;
 begin perform public.wv_clientes('criar',cliente||'{"name":"Outra"}'::jsonb); raise exception 'Reenvio divergente de cliente';
  exception when unique_violation then null; end;
 perform public.wv_servicos('criar',servico);
 perform public.wv_servicos('criar',segundo);
 begin perform public.wv_servicos('editar',servico||jsonb_build_object('name',repeat('x',41))); raise exception 'Nome de serviço muito longo';
  exception when check_violation then null; end;
 begin perform public.wv_servicos('excluir',servico); raise exception 'Exclusão aceita';
  exception when check_violation then null; end;
 if public.wv_servicos('criar',servico) is distinct from jsonb_build_object('services',jsonb_build_array(servico,segundo))
 then raise exception 'Ordem, centavos ou reenvio'; end if;
 for item in select value from jsonb_array_elements('[{"price":-1},{"price":0},{"price":1.001},{"price":10000000},{"price":"20"},{"min":null},{"min":0},{"min":721},{"min":1.5},{"min":596},{"name":"  "},{"loja":1}]') loop
  begin perform public.wv_servicos('editar',servico||item); raise exception 'Serviço inválido aceito %',item;
   exception when check_violation then null; end;
 end loop;
 begin perform public.wv_servicos('editar',segundo||'{"name":"  CORTE "}'::jsonb); raise exception 'Nome duplicado';
  exception when unique_violation then null; end;
 begin perform public.wv_servicos('criar',servico||'{"price":1}'::jsonb); raise exception 'Reenvio divergente';
  exception when unique_violation then null; end;

 perform set_config('request.jwt.claim.sub',barbeiro::text,true);
 if public.wv_clientes('ler','{}') is distinct from '{"clients":[]}'::jsonb then raise exception 'Cliente alheio'; end if;
 begin perform public.wv_clientes('criar',outro||'{"contact":"ana@example.org"}'::jsonb); raise exception 'Contato duplicado';
  exception when unique_violation then null; end;
 if public.wv_clientes('criar',outro)#>>'{clients,0,contact}' is distinct from '+5538999991234' then raise exception 'Telefone'; end if;
 if jsonb_array_length(public.wv_clientes('criar',outro||'{"contact":"+5538999991234"}'::jsonb)->'clients')<>1
 then raise exception 'Reenvio de telefone internacional'; end if;
 if public.wv_servicos('ler',null)->'services' is distinct from jsonb_build_array(servico,segundo) then raise exception 'Catálogo da equipe'; end if;
 begin perform public.wv_servicos('editar',servico); raise exception 'Edição indevida';
  exception when insufficient_privilege then null; end;
 begin perform public.wv_servicos('criar',servico); raise exception 'Criação indevida';
  exception when insufficient_privilege then null; end;
 perform public.wv_salvar_turno(loja,barbeiro,public.wv_turno(loja,barbeiro)||'{"week":[null,{"start":540,"end":575},null,null,null,null,null]}'::jsonb);
 perform set_config('request.jwt.claim.sub',dono::text,true);
 if jsonb_array_length(public.wv_clientes('ler','{}')->'clients')<>2 then raise exception 'Lista do dono'; end if;
 begin perform public.wv_servicos('editar',servico||'{"min":31}'::jsonb); raise exception 'Ignorou turno do barbeiro';
  exception when check_violation then null; end;

 -- Restaura o turno diário para a reserva de amanhã, qualquer que seja o dia da semana.
 perform set_config('request.jwt.claim.sub',barbeiro::text,true);
 perform public.wv_salvar_turno(loja,barbeiro,public.wv_turno(loja,barbeiro)-'week'||'{"end":575}'::jsonb);
 if public.wv_turno(loja,barbeiro) ? 'week' then raise exception 'Não removeu a escala'; end if;
 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
 if public.wv_clientes('ler','{}') is distinct from '{"clients":[]}'::jsonb
 or public.wv_servicos('ler','{}') is distinct from '{"services":[]}'::jsonb then raise exception 'Misturou unidades'; end if;
 begin perform public.wv_servicos('editar',servico); raise exception 'Editou outra unidade';
  exception when no_data_found then null; end;
 perform public.wv_clientes('criar',cliente||'{"id":"22000000-0000-4000-8000-000000000003"}'::jsonb);
end $$;

reset role;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
 values('21000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',
 '22000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000002',
 ((wv_interno.agora_loja()::date+1)+time '09:00') at time zone 'America/Sao_Paulo');
set local role authenticated;
do $$
declare
 editado constant jsonb:='{"id":"23000000-0000-4000-8000-000000000002","name":"Novo","min":20,"price":10.05}';
begin
 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
 if public.wv_clientes('ler','{}')#>>'{clients,0,name}' is distinct from 'Ana' then raise exception 'Cliente da agenda ausente'; end if;
 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
 perform public.wv_servicos('editar',editado);
 if public.wv_servicos('editar',editado)#>'{services,0}' is distinct from editado then raise exception 'Falhou edição'; end if;
end $$;
reset role;
do $$ begin
 if not exists(select from public.reservas where servico_id='23000000-0000-4000-8000-000000000002' and preco=2599 and duracao=30)
 then raise exception 'Reserva anterior alterada'; end if;
 raise notice 'OK | Cadastros, perfis, unidades, validação, reenvios, turnos e preservação da reserva';
end $$;
insert into public.clientes(loja_id,nome,email,cadastrado_por)
select '21000000-0000-4000-8000-000000000001','Fictício '||i,i||'@example.org','20000000-0000-4000-8000-000000000001'
from generate_series(1,205) i;
set local role authenticated;
do $$
declare pagina jsonb; todas jsonb:='[]'; cursor_id text;
begin
 perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
 for i in 1..3 loop
  pagina:=public.wv_clientes('ler',case when cursor_id is null then '{}'::jsonb else jsonb_build_object('after',cursor_id) end);
  if jsonb_array_length(pagina->'clients')>100 then raise exception 'Página grande demais'; end if;
  todas:=todas||(pagina->'clients');
  cursor_id:=pagina->>'next';
  if (i<3)<>(cursor_id is not null) then raise exception 'Cursor inconsistente'; end if;
 end loop;
 if (select count(distinct value->>'id') from jsonb_array_elements(todas))<>207 then raise exception 'Faltou cliente'; end if;
 begin perform public.wv_clientes('ler','{"after":"inválido"}'); raise exception 'Cursor inválido aceito';
 exception when check_violation then null; end;
 raise notice 'OK | 207 clientes em três páginas';
end $$;
rollback;
