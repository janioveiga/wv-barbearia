-- Após mfa.sql e historico-feedback.sql. Somente o dono com segundo fator.
begin;
create table if not exists wv_interno.feedback (
 loja_id uuid primary key references public.lojas(id),
 revisao integer not null default 0 check(revisao>=0),
 feedbacks jsonb check(jsonb_typeof(feedbacks)='array' and jsonb_array_length(feedbacks) between 1 and 10)
);
create table if not exists wv_interno.eventos_feedback (
 loja_id uuid not null references public.lojas(id),
 autor uuid not null,
 instante timestamptz not null default clock_timestamp(),
 acao text not null check(acao in ('salvar','restaurar','exportar')),
 revisao integer not null,
 individual boolean,
 identificado boolean
);
create index if not exists eventos_feedback_loja_idx on wv_interno.eventos_feedback(loja_id,instante);
alter table wv_interno.feedback enable row level security;
alter table wv_interno.eventos_feedback enable row level security;
revoke all on wv_interno.feedback,wv_interno.eventos_feedback from public,anon,authenticated;
create or replace function wv_interno.gerir_feedback(p_acao text,p_dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil jsonb := wv_interno.meu_perfil();
 unidade uuid := (perfil->>'unidade')::uuid;
 pessoa uuid;
 individual boolean;
 identificado boolean;
 atual integer;
 textos jsonb;
begin
 if unidade is null or (perfil->>'dono') is distinct from 'true' or auth.jwt()->>'aal' is distinct from 'aal2'
 then raise insufficient_privilege; end if;
 if jsonb_typeof(p_dados) is distinct from 'object' then raise invalid_parameter_value; end if;
 case p_acao
 when 'ler' then
  if p_dados<>'{}'::jsonb then raise invalid_parameter_value; end if;
 when 'exportar' then
  if p_dados-array['individual','identificado','cliente']<>'{}'::jsonb
   or jsonb_typeof(p_dados->'individual') is distinct from 'boolean'
   or jsonb_typeof(p_dados->'identificado') is distinct from 'boolean'
  then raise invalid_parameter_value; end if;
  individual:=(p_dados->>'individual')::boolean;
  identificado:=(p_dados->>'identificado')::boolean;
  if individual then
   if coalesce(p_dados->>'cliente','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   then raise invalid_parameter_value; end if;
   pessoa:=(p_dados->>'cliente')::uuid;
   if not exists(select from public.clientes c where c.loja_id=unidade and c.id=pessoa)
   then raise invalid_parameter_value; end if;
  elsif p_dados?'cliente' then raise invalid_parameter_value;
  end if;
 when 'salvar','restaurar' then
  if jsonb_typeof(p_dados->'revisao') is distinct from 'number'
    or (p_dados->>'revisao') !~ '^[0-9]{1,10}$' then raise invalid_parameter_value; end if;
  if p_acao='salvar' then
   textos:=p_dados->'feedbacks';
   if p_dados-array['revisao','feedbacks']<>'{}'::jsonb or jsonb_typeof(textos) is distinct from 'array'
   then raise invalid_parameter_value; end if;
   if jsonb_array_length(textos) not between 1 and 10 or exists(
    select from jsonb_array_elements(textos) e(v)
    where jsonb_typeof(v)<>'string' or length(v#>>'{}')>600 or (v#>>'{}') !~ '[^[:space:]]'
   ) then raise invalid_parameter_value; end if;
  elsif p_dados-'revisao'<>'{}'::jsonb then raise invalid_parameter_value;
  end if;
  -- Se dois aparelhos iniciarem na revisão zero, somente um poderá avançar.
  insert into wv_interno.feedback(loja_id) values(unidade) on conflict do nothing;
  update wv_interno.feedback set revisao=revisao+1,feedbacks=textos
   where loja_id=unidade and revisao=(p_dados->>'revisao')::bigint;
  if not found then raise serialization_failure using message='Orientações alteradas em outra sessão.'; end if;
 else raise invalid_parameter_value;
 end case;
 select f.revisao,f.feedbacks into atual,textos from wv_interno.feedback f where f.loja_id=unidade;
 atual:=coalesce(atual,0);
 if p_acao<>'ler' then
  insert into wv_interno.eventos_feedback(loja_id,autor,acao,revisao,individual,identificado)
   values(unidade,auth.uid(),p_acao,atual,individual,identificado);
 end if;
 if p_acao='exportar' then
  return jsonb_build_object('historico',wv_interno.historico_feedback(unidade,pessoa,identificado));
 end if;
 return jsonb_build_object('revisao',atual,'feedbacks',textos);
end $$;
create or replace function public.wv_feedback(p_acao text,p_dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.gerir_feedback(p_acao,p_dados)
$$;
revoke all on function public.wv_feedback(text,jsonb),wv_interno.gerir_feedback(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_feedback(text,jsonb),wv_interno.gerir_feedback(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
