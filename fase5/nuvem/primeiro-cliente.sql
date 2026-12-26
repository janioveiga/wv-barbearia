-- Piloto local de uma única loja. Aplicar após vinculo.sql, na mesma transação.
alter table wv_interno.eventos_vinculo
 drop constraint if exists eventos_vinculo_acao_check,
 add constraint eventos_vinculo_acao_check check (acao in ('convite','vinculo','primeiro_cliente'));

create or replace function wv_interno.primeiro_cliente(nome text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 conta constant uuid:=auth.uid();
 unidade uuid;
 correio text;
 titular text;
 ficha uuid;
begin
 if conta is null then raise insufficient_privilege; end if;
 if nome is null or length(nome)>50 or nome ~ '[[:cntrl:]<>]' or nome !~ '[[:alpha:]À-ÖØ-öø-ÿ]'
 then raise check_violation using message='Confira o nome'; end if;
 titular:=btrim(regexp_replace(nome,'[[:space:]]+',' ','g'));

 -- Mesmo bloqueio de aceitar_convite. Uma conta só pode ter uma ficha neste piloto.
 perform pg_advisory_xact_lock(hashtextextended(conta::text,42));
 select lower(btrim(u.email)) into strict correio from auth.users u
 where u.id=conta and u.email_confirmed_at is not null for share;
 if correio is null or length(correio)>254 or length(split_part(correio,'@',1))>64
   or correio !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or exists(select from public.clientes c where c.usuario_id=conta)
 then raise insufficient_privilege; end if;

 -- Não escolher entre lojas, inclusive se a configuração mudar durante a operação.
 lock table public.lojas in share mode;
 select l.id into strict unidade from public.lojas l;
 -- A unicidade por loja resguarda também inclusões simultâneas pela equipe.
 insert into public.clientes(loja_id,nome,email,usuario_id,cadastrado_por)
 values(unidade,titular,correio,conta,conta)
 on conflict do nothing returning id into ficha;
 if not found then raise insufficient_privilege; end if;
 insert into wv_interno.eventos_vinculo(loja_id,cliente_id,autor,acao)
 values(unidade,ficha,conta,'primeiro_cliente');
 return '{"linked":true}'::jsonb;
exception when no_data_found or too_many_rows then raise insufficient_privilege;
end $$;

create or replace function public.wv_primeiro_cliente(nome text)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.primeiro_cliente(nome)
$$;
revoke all on function public.wv_primeiro_cliente(text),wv_interno.primeiro_cliente(text)
 from public,anon,authenticated;
grant execute on function public.wv_primeiro_cliente(text),wv_interno.primeiro_cliente(text)
 to authenticated;
notify pgrst,'reload schema';
