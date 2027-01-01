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
 rotina regprocedure;
 assinatura text;
 privado boolean:=coalesce(current_setting('wv.modo_vagas',true),'publico')='privado';
 tabelas regclass[]:=array['public.lojas','public.profissionais','public.clientes','public.servicos',
  'public.reservas','public.historico','public.recebimentos','public.despesas','public.metas',
  'wv_interno.feedback','wv_interno.eventos_feedback','wv_interno.eventos_contato',
  'wv_interno.historico_turnos','wv_interno.auditoria','wv_interno.pedidos_privacidade']::regclass[];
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
    select from auth.mfa_factors f where f.user_id=p.usuario_id and f.status='verified' and f.factor_type='totp'))
 then raise exception 'WV_FATOR_AUSENTE | Há integrantes da equipe sem segundo fator verificado.'; end if;

 if exists(select from pg_catalog.pg_class where oid=any(tabelas) and not relrowsecurity)
 then raise exception 'WV_ISOLAMENTO | Há tabelas sem proteção por linha.'; end if;

 foreach objeto in array array[
  'public.lojas','public.profissionais','public.clientes','public.servicos','public.reservas',
  'public.recebimentos','public.despesas','public.metas','wv_interno.turnos','wv_interno.ocupacoes'
 ]::regclass[] loop
  if not exists(select from pg_catalog.pg_trigger where tgrelid=objeto and tgname='auditar_mudanca'
     and tgenabled in ('O','A') and tgtype=29 and tgqual is null
     and tgfoid='wv_interno.auditar_mudanca()'::regprocedure)
  then raise exception 'WV_AUDITORIA | Confira a auditoria de %.',objeto; end if;
 end loop;
 foreach papel in array array['anon','authenticated'] loop
  if exists(select from pg_catalog.pg_roles where rolname=papel and
     (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))
  then raise exception 'WV_PAPEL | O perfil % tem poderes administrativos.',papel; end if;
  -- Inclui tabelas e visões internas de auditoria e convites adicionadas em novas versões.
  for objeto in select oid::regclass from pg_catalog.pg_class
   where oid=any(tabelas) or oid='public.relatorio_diario'::regclass
      or (relnamespace='wv_interno'::regnamespace and relkind in ('r','p','v','m','f'))
  loop
   if has_any_column_privilege(papel,objeto,'SELECT,INSERT,UPDATE,REFERENCES')
     or has_table_privilege(papel,objeto,'DELETE,TRUNCATE,TRIGGER')
   then raise exception 'WV_ACESSO_DIRETO | Revise as permissões de % em %.',papel,objeto; end if;
  end loop;
  if has_function_privilege(papel,'wv_interno.historico_feedback(uuid,uuid,boolean)','EXECUTE')
  then raise exception 'WV_EXPORTACAO_DIRETA | Exportação acessível sem autorização do painel.'; end if;
 end loop;
 -- A consulta pública de horários é a única exceção entre as funções do piloto.
 foreach rotina in array array[
  'public.wv_agenda(text,jsonb)','public.wv_pausas(text,jsonb)','public.wv_estado(text,jsonb)',
  'public.wv_autoatendimento(text,jsonb)','public.wv_clientes(text,jsonb)','public.wv_servicos(text,jsonb)',
  'public.wv_meus_dados(text,jsonb)','public.wv_corrigir_ficha(jsonb)','public.wv_feedback(text,jsonb)',
  'public.wv_historico_turno(uuid,uuid)','public.wv_meu_perfil()','public.wv_turno(uuid,uuid)',
  'public.wv_salvar_turno(uuid,uuid,jsonb)','public.wv_primeiro_cliente(text)',
  'public.wv_profissionais(text,jsonb)','public.wv_convite_equipe(text,uuid)',
  'public.wv_convite(uuid)','public.wv_aceitar_convite(uuid)','public.wv_solicitar_privacidade(text)'
 ]::regprocedure[] loop
  if has_function_privilege('anon',rotina,'EXECUTE')
    or not has_function_privilege('authenticated',rotina,'EXECUTE')
  then raise exception 'WV_FUNCAO | Confira as permissões de %.',rotina; end if;
 end loop;
 if coalesce(current_setting('wv.modo_vagas',true),'publico') not in ('publico','privado')
    or has_function_privilege('anon','public.wv_vagas_publicas(text,jsonb)','EXECUTE')
       is distinct from (coalesce(current_setting('wv.modo_vagas',true),'publico')='publico')
    or not has_function_privilege('authenticated','public.wv_vagas_publicas(text,jsonb)','EXECUTE')
 then raise exception 'WV_VAGAS | Confira as permissões da consulta de horários.'; end if;
 -- A cópia pode ser anterior à retirada de uma autorização.
 if to_regclass('wv_interno.numeros_equipe') is not null then
  if exists(select from wv_interno.numeros_equipe) then
   raise exception 'WV_WHATSAPP_VINCULO | Exija novo vínculo dos números da equipe.';
  end if;
 end if;
 if to_regclass('wv_interno.desafios_whatsapp') is not null then
  if exists(select from wv_interno.desafios_whatsapp where destino is not null) then
   raise exception 'WV_WHATSAPP_DESAFIO | Invalide os códigos de vínculo restaurados.';
  end if;
 end if;
 if to_regclass('wv_interno.aceites_lembretes') is not null then
  if exists(select from wv_interno.aceites_lembretes) then
   raise exception 'WV_WHATSAPP_ACEITE | Solicite novo consentimento para lembretes.';
  end if;
 end if;
 if to_regclass('wv_interno.limites_avisos') is not null then
  if exists(select from wv_interno.limites_avisos where mensal>0) then
   raise exception 'WV_WHATSAPP_COTA | Pause a cota de avisos antes de liberar a base.';
  end if;
 end if;
 for rotina in select oid::regprocedure from pg_catalog.pg_proc
 where (pronamespace='public'::regnamespace and proname in
 ('wv_whatsapp','wv_respostas','wv_confirmar_whatsapp','wv_entrega_aviso','wv_proximo_aviso','wv_resultado_aviso'))
 or (pronamespace='wv_interno'::regnamespace and proname in
 ('assistente','confirmar_whatsapp','entrega_aviso','proximo_aviso','resultado_aviso'))
 loop
  if has_function_privilege('anon',rotina,'EXECUTE')
   or has_function_privilege('authenticated',rotina,'EXECUTE')
   or not has_function_privilege('service_role',rotina,'EXECUTE')
  then raise exception 'WV_WHATSAPP_PERMISSAO | Confira as permissões de %.',rotina; end if;
 end loop;
 if exists(select from wv_interno.convites where expira_em>clock_timestamp())
 or exists(select from wv_interno.convites_equipe where expira_em>clock_timestamp())
 then raise exception 'WV_CONVITE_ATIVO | Invalide convites antigos antes de liberar a cópia.'; end if;
 if to_regclass('wv_interno.numeros_equipe') is not null or privado then
  foreach assinatura in array array['public.wv_avisos(text,jsonb)','public.wv_meu_whatsapp(text,jsonb)','public.wv_lembretes(text,jsonb)']
  loop
   rotina:=to_regprocedure(assinatura);
   if rotina is null or has_function_privilege('anon',rotina,'EXECUTE')
    or not has_function_privilege('authenticated',rotina,'EXECUTE')
   then raise exception 'WV_FUNCAO | Confira a função %.',assinatura; end if;
  end loop;
  foreach assinatura in array array['public.wv_whatsapp(text,text,jsonb)','public.wv_confirmar_whatsapp(text,text)',
   'public.wv_respostas(uuid)','public.wv_proximo_aviso()','public.wv_resultado_aviso(uuid,boolean)','public.wv_entrega_aviso(uuid,text)']
  loop
   if to_regprocedure(assinatura) is null then raise exception 'WV_ROTINA_AUSENTE | Falta a função %.',assinatura; end if;
  end loop;
 end if;
 if privado then
  if exists(select from pg_catalog.pg_class where relnamespace='wv_interno'::regnamespace and relkind in ('r','p') and not relrowsecurity)
  then raise exception 'WV_ISOLAMENTO | Há uma tabela interna sem proteção por linha.'; end if;
  if exists(select from pg_catalog.pg_proc where pronamespace='public'::regnamespace and left(proname,3)='wv_'
            and has_function_privilege('anon',oid,'EXECUTE'))
  then raise exception 'WV_ROTINA_PUBLICA | Uma função do piloto privado pode ser chamada sem login.'; end if;
  if to_regclass('pg_temp.wv_equipe_aprovada') is null then
   raise exception 'WV_EQUIPE_AUSENTE | Confira a equipe atual com o responsável.'; end if;
  if exists(select from (select loja_id,id profissional_id,usuario_id,dono from public.profissionais where usuario_id is not null) p
      full join pg_temp.wv_equipe_aprovada e using(loja_id,profissional_id,usuario_id,dono)
      where p.profissional_id is null or e.profissional_id is null)
  then raise exception 'WV_EQUIPE_DIVERGENTE | Os vínculos ou os perfis diferem da equipe aprovada.'; end if;
 end if;
 if to_regclass('pg_temp.wv_descartes') is null then
  raise exception 'WV_LISTA_AUSENTE | Carregue o registro externo de descartes nesta sessão.';
 end if;
 if current_setting('wv.total_descartes',true) is distinct from (select count(*)::text from pg_temp.wv_descartes)
 then raise exception 'WV_LISTA_INCOMPLETA | Confira o total independente de protocolos.';end if;
 if exists(select from pg_temp.wv_descartes d
   left join public.clientes c on c.loja_id=d.loja_id and c.id=d.cliente_id
   left join wv_interno.pedidos_privacidade p on p.id=d.protocolo and p.loja_id=d.loja_id
      and p.cliente_id=d.cliente_id and p.tipo='exclusao'
   where p.id is null or c.descartado_em is null or c.nome is distinct from 'Cadastro removido'
     or num_nonnulls(c.email,c.telefone,c.usuario_id,c.cadastrado_por)>0)
 then raise exception 'WV_DESCARTE_PENDENTE | Reconcilie os descartes antes de liberar o acesso.';end if;
 if exists(select from public.clientes c where c.descartado_em is not null and not exists(
   select from pg_temp.wv_descartes d where d.cliente_id=c.id and d.loja_id=c.loja_id))
 then raise exception 'WV_LISTA_INCOMPLETA | Falta registrar um descarte na lista externa.';end if;
 foreach objeto in array array['public.clientes','public.reservas']::regclass[] loop
  if not exists(select from pg_catalog.pg_trigger where tgrelid=objeto and tgname='proteger_descarte'
     and tgenabled in ('O','A') and tgqual is null and tgattr=''::int2vector
     and tgtype=case when objeto='public.clientes'::regclass then 19 else 23 end
     and tgfoid='wv_interno.proteger_descarte()'::regprocedure)
  then raise exception 'WV_DESCARTE_PROTECAO | Confira bloqueio de fichas retiradas.';end if;
 end loop;
 foreach papel in array array['anon','authenticated'] loop
  if has_function_privilege(papel,'wv_interno.descartar_ficha(uuid,uuid,uuid)','EXECUTE')
  then raise exception 'WV_DESCARTE_ACESSO | Descarte administrativo acessível ao aplicativo.';end if;
 end loop;
 raise notice 'OK | Contas vinculadas, segundo fator da equipe e permissões essenciais conferidos.';
end $$;
rollback;
