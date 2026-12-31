-- Somente leitura. Não acessa fichas nem substitui o teste de permissões ou de comportamento.
with esperado(assinatura) as (values
 ('public.wv_aceitar_convite(uuid)'),
 ('public.wv_agenda(text,jsonb)'),
 ('public.wv_autoatendimento(text,jsonb)'),
 ('public.wv_avisos(text,jsonb)'),
 ('public.wv_clientes(text,jsonb)'),
 ('public.wv_confirmar_whatsapp(text,text)'),
 ('public.wv_convite(uuid)'),
 ('public.wv_convite_equipe(text,uuid)'),
 ('public.wv_corrigir_ficha(jsonb)'),
 ('public.wv_entrega_aviso(uuid,text)'),
 ('public.wv_estado(text,jsonb)'),
 ('public.wv_feedback(text,jsonb)'),
 ('public.wv_historico_turno(uuid,uuid)'),
 ('public.wv_lembretes(text,jsonb)'),
 ('public.wv_meu_perfil()'),
 ('public.wv_meu_whatsapp(text,jsonb)'),
 ('public.wv_meus_dados(text,jsonb)'),
 ('public.wv_pausas(text,jsonb)'),
 ('public.wv_primeiro_cliente(text)'),
 ('public.wv_profissionais(text,jsonb)'),
 ('public.wv_proximo_aviso()'),
 ('public.wv_respostas(uuid)'),
 ('public.wv_resultado_aviso(uuid,boolean)'),
 ('public.wv_salvar_turno(uuid,uuid,jsonb)'),
 ('public.wv_servicos(text,jsonb)'),
 ('public.wv_solicitar_privacidade(text)'),
 ('public.wv_turno(uuid,uuid)'),
 ('public.wv_vagas_publicas(text,jsonb)'),
 ('public.wv_whatsapp(text,text,jsonb)')
), catalogo as (
 select assinatura,to_regprocedure(assinatura) as rotina from esperado
)
select count(*) as previstas,count(rotina) as presentes,
 array_agg(assinatura order by assinatura) filter(where rotina is null) as ausentes
from catalogo;
