-- Apenas no banco descartável, após a preparação do piloto.
begin;
set local timezone='Pacific/Kiritimati';
insert into auth.users(id,email_confirmed_at)
 select ('12000000-0000-4000-8000-00000000000'||n)::uuid,case when n<>4 then now() end
 from generate_series(1,5) n;
insert into public.lojas(id,nome) values
 ('12000000-0000-4000-8000-000000000001','A'),
 ('12000000-0000-4000-8000-000000000003','B');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select id,id,case when right(id::text,1)='3' then id else '12000000-0000-4000-8000-000000000001'::uuid end,
 'Teste',right(id::text,1) in ('1','3') from auth.users
 where id between '12000000-0000-4000-8000-000000000001' and '12000000-0000-4000-8000-000000000004';

set local role authenticated;
do $$
declare
 loja constant uuid:='12000000-0000-4000-8000-000000000001';
 pessoa constant uuid:='12000000-0000-4000-8000-000000000002';
 outra constant uuid:='12000000-0000-4000-8000-000000000003';
 pendente constant uuid:='12000000-0000-4000-8000-000000000004';
 hoje constant date:=(now() at time zone 'America/Sao_Paulo')::date;
 dados jsonb;
begin
 if has_function_privilege('anon','public.wv_historico_turno(uuid,uuid)','execute')
 or has_function_privilege('anon','wv_interno.historico_turno(uuid,uuid)','execute')
 or has_table_privilege('authenticated','wv_interno.historico_turnos','SELECT,INSERT,UPDATE,DELETE')
 then raise exception 'Acesso direto ao histórico'; end if;
 perform set_config('request.jwt.claim.sub',pessoa::text,true);
 if public.wv_historico_turno(loja,pessoa) is distinct from
    jsonb_build_array(jsonb_build_object('date',hoje,'start',540,'end',1140)) then
    raise exception 'Padrão, data ou campos indevidos'; end if;
 dados:=public.wv_turno(loja,pessoa);
 perform public.wv_salvar_turno(loja,pessoa,dados||'{"start":480}'::jsonb);
 perform public.wv_salvar_turno(loja,pessoa,dados||'{"start":510,"week":[null,{"start":480,"end":660},null,null,null,null,null]}'::jsonb);
 if public.wv_historico_turno(loja,pessoa) is distinct from jsonb_build_array(
    jsonb_build_object('date',hoje,'start',510,'end',1140,'week','[null,{"start":480,"end":660},null,null,null,null,null]'::jsonb))
 then raise exception 'Cobertura semanal, repetição ou dados excedentes'; end if;
 begin perform public.wv_historico_turno(loja,loja); raise exception 'Leu escala de colega';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',loja::text,true);
 begin perform public.wv_historico_turno(outra,outra); raise exception 'Outra loja';
 exception when insufficient_privilege then null; end;
 begin perform public.wv_historico_turno(loja,outra); raise exception 'Outra pessoa';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',pendente::text,true);
 begin perform public.wv_historico_turno(loja,pendente); raise exception 'Sem confirmação';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000005',true);
 begin perform public.wv_historico_turno(loja,pessoa); raise exception 'Sem vínculo';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Simula a passagem de três dias sem alterar o relógio do banco.
update wv_interno.historico_turnos set dia=dia-3
 where profissional_id='12000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
declare
 loja constant uuid:='12000000-0000-4000-8000-000000000001';
 pessoa constant uuid:='12000000-0000-4000-8000-000000000002';
 hoje constant date:=(now() at time zone 'America/Sao_Paulo')::date;
 lista jsonb;
begin
 perform set_config('request.jwt.claim.sub',pessoa::text,true);
 perform public.wv_salvar_turno(loja,pessoa,public.wv_turno(loja,pessoa)-'week'||'{"start":570}'::jsonb);
 perform set_config('request.jwt.claim.sub',loja::text,true);
 lista:=public.wv_historico_turno(loja,pessoa);
 if jsonb_array_length(lista)<>2 or (lista#>>'{0,date}')::date is distinct from hoje-3
    or lista#>>'{0,start}' is distinct from '510' or lista#>'{0,week}' is null
    or lista->1 is distinct from jsonb_build_object('date',hoje,'start',570,'end',1140)
 then raise exception 'Ordem, escopo do dono ou remoção da semana: %',lista; end if;
end $$;
reset role;
update public.profissionais set usuario_id=null where id='12000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub','12000000-0000-4000-8000-000000000002',true);
 begin perform public.wv_historico_turno('12000000-0000-4000-8000-000000000001','12000000-0000-4000-8000-000000000002');
 raise exception 'Conta revogada ainda lê o histórico';
 exception when insufficient_privilege then null; end;
 raise notice 'OK | Histórico de escalas por dia de São Paulo, folgas, troca de semana, perfis e isolamento';
end $$;
rollback;
