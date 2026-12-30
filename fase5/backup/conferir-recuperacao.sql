-- Conferência administrativa do piloto integrado em ambiente isolado.
-- Somente leitura. Nenhum nome, contato ou identificador é devolvido.
begin transaction isolation level repeatable read read only;
set local statement_timeout='30s';
set local search_path='';
do $$
declare
 pendentes bigint;
 objeto regclass;
 papel text;
begin
 if not exists(select from public.lojas) or exists(
    select l.id from public.lojas l left join public.profissionais p
      on p.loja_id=l.id and p.usuario_id is not null
    group by l.id having count(*) filter(where p.dono)<>1 or count(p.id)>3)
 then raise exception 'WV_EQUIPE | Confira a unidade, o dono e o limite de três profissionais.'; end if;

 -- Cadastros de balcão e profissionais desvinculados não precisam de conta.
 with vinculados as (
  select usuario_id from public.clientes where usuario_id is not null
  union all select usuario_id from public.profissionais where usuario_id is not null
 )
 select count(*) into pendentes from vinculados v left join auth.users u on u.id=v.usuario_id where u.id is null;
 if pendentes>0 then raise exception 'WV_CONTAS_AUSENTES | % vínculos sem conta recuperada.',pendentes; end if;
 if exists(select from public.profissionais where usuario_id is not null group by usuario_id having count(*)>1)
 or exists(select from public.clientes where usuario_id is not null group by usuario_id having count(*)>1)
 then raise exception 'WV_VINCULO_AMBIGUO | Confira contas vinculadas a mais de uma ficha do mesmo perfil.'; end if;
 if exists(select from auth.users u where u.email_confirmed_at is null and
   (exists(select from public.profissionais p where p.usuario_id=u.id)
    or exists(select from public.clientes c where c.usuario_id=u.id)))
 then raise exception 'WV_EMAIL_PENDENTE | Há contas vinculadas sem confirmação de e-mail.'; end if;
 if exists(select from public.profissionais p where p.usuario_id is not null and not exists(
    select from auth.mfa_factors f where f.user_id=p.usuario_id and f.status='verified'))
 then raise exception 'WV_FATOR_AUSENTE | Há integrantes da equipe sem segundo fator verificado.'; end if;

 foreach papel in array array['anon','authenticated'] loop
  foreach objeto in array array['public.clientes','public.reservas','public.recebimentos','public.despesas',
     'public.profissionais','wv_interno.feedback','wv_interno.eventos_feedback']::regclass[] loop
   if has_any_column_privilege(papel,objeto,'SELECT,INSERT,UPDATE,REFERENCES')
     or has_table_privilege(papel,objeto,'DELETE,TRUNCATE,TRIGGER')
   then raise exception 'WV_ACESSO_DIRETO | Revise as permissões de % em %.',papel,objeto; end if;
  end loop;
  if has_function_privilege(papel,'wv_interno.historico_feedback(uuid,uuid,boolean)','EXECUTE')
  then raise exception 'WV_EXPORTACAO_DIRETA | Exportação acessível sem autorização do painel.'; end if;
 end loop;
 if has_function_privilege('anon','public.wv_feedback(text,jsonb)','EXECUTE')
    or not has_function_privilege('authenticated','public.wv_feedback(text,jsonb)','EXECUTE')
 then raise exception 'WV_FEEDBACK | Confira as permissões da função de feedback.'; end if;
 raise notice 'OK | Contas vinculadas, segundo fator da equipe e permissões essenciais conferidos.';
end $$;
rollback;
