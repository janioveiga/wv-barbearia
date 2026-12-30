-- Aplicar após autoatendimento.sql, vinculo.sql, primeiro-cliente.sql e profissionais.sql.
-- Os únicos identificadores de autenticação vêm da sessão validada pelo Supabase.
begin;
create table if not exists wv_interno.eventos_contato (
 loja_id uuid not null,
 cliente_id uuid not null,
 autor uuid not null,
 acao text not null check(acao in ('nome','telefone','sincronizar_email','corrigir_ficha')),
 instante timestamptz not null default clock_timestamp()
);
create index if not exists eventos_contato_loja_idx on wv_interno.eventos_contato(loja_id,instante);
alter table wv_interno.eventos_contato enable row level security;
revoke all on wv_interno.eventos_contato from public,anon,authenticated;

-- A mesma normalização vale para o próprio cliente e para a ficha de balcão.
create or replace function wv_interno.campo_contato(campo text, entrada jsonb) returns text
language plpgsql immutable set search_path='' as $$
declare valor text:=entrada#>>'{}';
begin
 if jsonb_typeof(entrada) is distinct from 'string' or length(valor)>254 or valor ~ '[[:cntrl:]<>]'
 then raise invalid_parameter_value; end if;
 valor:=btrim(valor);
 if campo='nome' then
  if length(valor)>50 or valor !~ '[[:alpha:]À-ÖØ-öø-ÿ]' then raise invalid_parameter_value; end if;
  return regexp_replace(valor,'[[:space:]]+',' ','g');
 elsif campo='email' then
  valor:=lower(valor);
  if length(split_part(valor,'@',1))>64 or
    valor !~ '^[a-z0-9_+%-]+([.][a-z0-9_+%-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$'
  then raise invalid_parameter_value; end if;
  return valor;
 elsif campo='telefone' then
  valor:=regexp_replace(valor,'[ ()-]','','g');
  if valor ~ '^[+]?55[0-9]{10,11}$' then valor:=regexp_replace(valor,'^[+]?55',''); end if;
  if valor !~ '^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$' then raise invalid_parameter_value; end if;
  return '+55'||valor;
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function wv_interno.campo_contato(text,jsonb) from public,anon,authenticated;

create or replace function wv_interno.meus_dados(acao text,dados jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 conta constant uuid:=auth.uid();
 perfil constant jsonb:=wv_interno.perfil_cliente();
 ficha public.clientes%rowtype;
 confirmado text;
 valor text;
 mudou boolean:=false;
 metodos jsonb;
 agora bigint;
begin
 if conta is null or perfil is null then raise insufficient_privilege; end if;
 if jsonb_typeof(dados) is distinct from 'object' then raise invalid_parameter_value; end if;

 select lower(btrim(u.email)) into confirmado from auth.users u
  where u.id=conta and u.email_confirmed_at is not null for share;
 if not found then raise insufficient_privilege; end if;
 select * into ficha from public.clientes c where c.usuario_id=conta
   and c.loja_id=(perfil->>'unidade')::uuid and c.id=(perfil->>'cliente')::uuid for update;
 if not found then raise insufficient_privilege; end if;

 case acao
 when 'ler' then
  if dados<>'{}'::jsonb then raise invalid_parameter_value; end if;
 when 'nome' then
  if dados-'nome'<>'{}'::jsonb then raise invalid_parameter_value; end if;
  valor:=wv_interno.campo_contato('nome',dados->'nome');
  if ficha.nome is distinct from valor then
   update public.clientes set nome=valor where id=ficha.id returning * into ficha;
   mudou:=true;
  end if;
 when 'telefone' then
  if dados-'telefone'<>'{}'::jsonb then raise invalid_parameter_value; end if;
  -- iat de um token renovado não comprova que a senha foi digitada novamente.
  metodos:=auth.jwt()->'amr';
  agora:=floor(extract(epoch from clock_timestamp()));
  if jsonb_typeof(metodos) is distinct from 'array' then raise insufficient_privilege; end if;
  if not exists(select from jsonb_array_elements(metodos) m
    where m->>'method'='password' and case when m->>'timestamp' ~ '^[0-9]{1,11}$'
     then (m->>'timestamp')::bigint between agora-300 and agora else false end)
  then raise insufficient_privilege; end if;
  valor:=wv_interno.campo_contato('telefone',dados->'telefone');
  if ficha.telefone is distinct from valor then
   -- Quando instalado, limpar_aceite de avisos.sql invalida o consentimento.
   -- Não se escreve em auth.users nem se marca o telefone como verificado.
   update public.clientes set telefone=valor where id=ficha.id returning * into ficha;
   mudou:=true;
  end if;
 when 'validar_email' then
  if dados-'email'<>'{}'::jsonb then raise invalid_parameter_value; end if;
  valor:=wv_interno.campo_contato('email',dados->'email');
  if exists(select from public.clientes c where c.loja_id=ficha.loja_id and c.id<>ficha.id and c.email=valor)
  then raise unique_violation; end if;
 when 'sincronizar_email' then
  -- O novo endereço só passa a valer após o Supabase atualizar auth.users.email.
  if dados<>'{}'::jsonb then raise invalid_parameter_value; end if;
  if ficha.email is distinct from confirmado then
   valor:=wv_interno.campo_contato('email',to_jsonb(confirmado));
   update public.clientes set email=valor where id=ficha.id returning * into ficha;
   mudou:=true;
  end if;
 else raise invalid_parameter_value;
 end case;
 if mudou then
  insert into wv_interno.eventos_contato(loja_id,cliente_id,autor,acao)
   values(ficha.loja_id,ficha.id,conta,acao);
 end if;
 return jsonb_build_object('nome',ficha.nome,'telefone',ficha.telefone,'email',ficha.email);
exception when unique_violation then
 raise unique_violation using message='Contato indisponível.';
end $$;

create or replace function wv_interno.corrigir_ficha(dados jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 perfil constant jsonb:=wv_interno.meu_perfil();
 conta constant uuid:=auth.uid();
 unidade constant uuid:=(perfil->>'unidade')::uuid;
 profissional constant uuid:=(perfil->>'profissional')::uuid;
 ficha public.clientes%rowtype;
 titular text;
 correio text;
 fone text;
begin
 if perfil is null or conta is null then raise insufficient_privilege; end if;
 if jsonb_typeof(dados) is distinct from 'object' or dados-array['id','nome','contato']<>'{}'::jsonb
  or coalesce(dados->>'id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 then raise invalid_parameter_value; end if;
 -- Mesma visibilidade de cad_clientes. Nunca aceitar titular ou loja do navegador.
 perform from public.profissionais p where p.id=profissional and p.loja_id=unidade
  and p.usuario_id=conta and p.dono=(perfil->>'dono')::boolean for share;
 if not found then raise insufficient_privilege; end if;
 select * into ficha from public.clientes c
  where c.id=(dados->>'id')::uuid and c.loja_id=unidade and c.usuario_id is null and
  ((perfil->>'dono')::boolean or c.cadastrado_por=conta or exists(
    select from public.reservas r where r.loja_id=unidade and r.cliente_id=c.id and r.profissional_id=profissional))
  for update;
 if not found then raise insufficient_privilege; end if;
 titular:=wv_interno.campo_contato('nome',dados->'nome');
 if strpos(dados->>'contato','@')>0 then
  correio:=wv_interno.campo_contato('email',dados->'contato');
  -- Em fichas antigas com dois contatos a listagem exibe apenas o e-mail.
  if ficha.email is not null then fone:=ficha.telefone; end if;
 else
  fone:=wv_interno.campo_contato('telefone',dados->'contato');
 end if;
 if (ficha.nome,ficha.email,ficha.telefone) is distinct from (titular,correio,fone) then
  update public.clientes set nome=titular,email=correio,telefone=fone where id=ficha.id;
  insert into wv_interno.eventos_contato(loja_id,cliente_id,autor,acao)
   values(unidade,ficha.id,conta,'corrigir_ficha');
 end if;
 return '{"ok":true}'::jsonb;
exception when unique_violation then
 raise unique_violation using message='Contato indisponível.';
end $$;
create or replace function public.wv_meus_dados(acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.meus_dados(acao,dados)
$$;
create or replace function public.wv_corrigir_ficha(dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.corrigir_ficha(dados)
$$;
revoke all on function public.wv_meus_dados(text,jsonb),public.wv_corrigir_ficha(jsonb),
 wv_interno.meus_dados(text,jsonb),wv_interno.corrigir_ficha(jsonb) from public,anon,authenticated;
grant execute on function public.wv_meus_dados(text,jsonb),public.wv_corrigir_ficha(jsonb),
 wv_interno.meus_dados(text,jsonb),wv_interno.corrigir_ficha(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
