-- Aplicar depois de piloto.sql e desempenho.sql. A unidade vem somente do vínculo confirmado.
create index if not exists despesas_pagina_idx on public.despesas(loja_id,data desc,id);

create or replace function wv_interno.piloto_estado(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil jsonb := wv_interno.meu_perfil();
 unidade uuid := (perfil->>'unidade')::uuid;
 dono boolean := (perfil->>'dono')::boolean;
 hoje date := (now() at time zone 'America/Sao_Paulo')::date;
 mes_atual date := date_trunc('month',hoje::timestamp)::date;
 reais numeric;
 centavos integer;
 codigo uuid;
 dia date;
 item text;
 categoria_informada text;
 depois uuid;
 data_anterior date;
 itens jsonb := '[]'::jsonb;
begin
 if unidade is null or dono is null or (not dono and acao is distinct from 'ler')
 then raise insufficient_privilege; end if;

 if acao in ('meta','despesas') then
  if jsonb_typeof(dados->(case when acao='meta' then 'goal' else 'amount' end)) is distinct from 'number'
  then raise invalid_parameter_value; end if;
  reais := (dados->>(case when acao='meta' then 'goal' else 'amount' end))::numeric;
  if reais<=0 or reais>=10000000 or reais<>round(reais,2)
  then raise invalid_parameter_value; end if;
  centavos := (reais*100)::integer;
 end if;

 case acao
 when 'ler' then
  if dados is not null and dados <> '{}'::jsonb then
   if not dono then raise insufficient_privilege; end if;
   if jsonb_typeof(dados)<>'object' then raise invalid_parameter_value; end if;
   if dados-'after'<>'{}'::jsonb or coalesce(dados->>'after','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   then raise invalid_parameter_value; end if;
   depois:=(dados->>'after')::uuid;
   select data into data_anterior from public.despesas where loja_id=unidade and id=depois and data between hoje-119 and hoje;
   if not found then raise invalid_parameter_value; end if;
  end if;
 when 'loja' then
  if jsonb_typeof(dados->'open') is distinct from 'boolean' or dados-'open' <> '{}'::jsonb
  then raise invalid_parameter_value; end if;
  update public.lojas set aberta=(dados->>'open')::boolean where id=unidade;
 when 'meta' then
  if dados-'goal' <> '{}'::jsonb then raise invalid_parameter_value; end if;
  insert into public.metas(loja_id,mes,valor) values (unidade,mes_atual,centavos)
   on conflict(loja_id,mes) do update set valor=excluded.valor;
 when 'despesas' then
  item := dados->>'item';
  categoria_informada := dados->>'category';
  if dados-array['id','item','category','date','amount'] <> '{}'::jsonb
    or jsonb_typeof(dados->'item') is distinct from 'string'
    or length(item)>55 or item ~ '[[:cntrl:]]' or item !~ '[^[:space:]]'
    or categoria_informada is null or categoria_informada not in
     ('Aluguel','Água e energia','Internet','Produtos','Equipamentos','Manutenção','Impostos','Outras despesas')
    or coalesce(dados->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or coalesce(dados->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then raise invalid_parameter_value; end if;
  codigo := (dados->>'id')::uuid;
  item := btrim(item);
  begin
   dia := (dados->>'date')::date;
  exception when datetime_field_overflow or invalid_datetime_format then
   raise invalid_parameter_value;
  end;
  if dia not between hoje-65 and hoje then raise invalid_parameter_value; end if;
  insert into public.despesas(id,loja_id,descricao,categoria,valor,data)
   values (codigo,unidade,item,categoria_informada,centavos,dia)
   on conflict(id) do nothing;
  -- Reenvio só é sucesso se todos os dados coincidirem na mesma unidade.
  if not found and not exists (
   select from public.despesas d where d.id=codigo and d.loja_id=unidade
    and d.descricao=item and d.categoria=categoria_informada and d.valor=centavos and d.data=dia
  ) then raise unique_violation using message='Conflito no lançamento.'; end if;
 else raise invalid_parameter_value;
 end case;

 if dono then
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'item',d.descricao,'category',d.categoria,
    'amount',d.valor/100.0,'date',d.data) order by d.data desc,d.id),'[]'::jsonb) into itens
  from (
   select id,descricao,categoria,valor,data from public.despesas
   where loja_id=unidade and data between hoje-119 and coalesce(data_anterior,hoje)
    and (depois is null or data<data_anterior or id>depois)
   order by data desc,id limit 101
  ) d;
 end if;
 return (select jsonb_build_object(
   'open',l.aberta,
   'goal',case when dono then coalesce((select m.valor/100.0 from public.metas m
     where m.loja_id=unidade and m.mes=mes_atual),12000) end,
   'expenses',itens-100
 ) || case when jsonb_array_length(itens)>100 then jsonb_build_object('next',itens->99->>'id')
       else '{}'::jsonb end from public.lojas l where l.id=unidade);
end $$;

create or replace function public.wv_estado(acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.piloto_estado(acao,dados)
$$;
revoke all on function public.wv_estado(text,jsonb),wv_interno.piloto_estado(text,jsonb)
 from public,anon,authenticated;
grant execute on function public.wv_estado(text,jsonb),wv_interno.piloto_estado(text,jsonb)
 to authenticated;
notify pgrst,'reload schema';
