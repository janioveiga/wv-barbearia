-- Aplicar depois de piloto.sql e desempenho.sql, em uma transação.
-- A ordem do catálogo independe do nome e não muda na edição.
alter table public.servicos add column if not exists criado_em timestamptz not null default clock_timestamp();

create or replace function wv_interno.cad_clientes(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil constant jsonb:=wv_interno.meu_perfil();
 unidade constant uuid:=(perfil->>'unidade')::uuid;
 profissional constant uuid:=(perfil->>'profissional')::uuid;
 autor constant uuid:=auth.uid();
 chave uuid;
 nome_cliente text;
 contato text;
 correio text;
 fone text;
 depois uuid;
 itens jsonb;
begin
 if perfil is null then raise insufficient_privilege; end if;
 if acao='ler' and coalesce(dados,'{}'::jsonb)='{}'::jsonb then
  null;
 elsif acao='ler' and jsonb_typeof(dados)='object' and dados-'after'='{}'::jsonb
   and dados->>'after' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
  depois:=(dados->>'after')::uuid;
 elsif acao='criar' then
  if jsonb_typeof(dados) is distinct from 'object' then raise check_violation; end if;
  if dados-array['id','name','contact']<>'{}'::jsonb
     or jsonb_typeof(dados->'name') is distinct from 'string'
     or jsonb_typeof(dados->'contact') is distinct from 'string'
     or coalesce(dados->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or length(dados->>'name')>50 or length(dados->>'contact')>254
     or (dados->>'name')||(dados->>'contact') ~ '[[:cntrl:]]'
  then raise check_violation; end if;
  chave:=(dados->>'id')::uuid;
  nome_cliente:=btrim(regexp_replace(dados->>'name','[[:space:]]+',' ','g'));
  if nome_cliente='' then raise check_violation; end if;
  contato:=lower(btrim(dados->>'contact'));
  if strpos(contato,'@')>0 then
   if length(split_part(contato,'@',1))>64
      or contato !~ '^[a-z0-9_+%-]+([.][a-z0-9_+%-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$'
   then raise check_violation; end if;
   correio:=contato;
  else
   if contato !~ '^[+]?[0-9 ()-]+$' then raise check_violation; end if;
   fone:=regexp_replace(contato,'[ ()-]','','g');
   if fone ~ '^[+]?55[0-9]{10,11}$' then fone:=regexp_replace(fone,'^[+]?55',''); end if;
   if fone !~ '^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$' then raise check_violation; end if;
   fone:='+55'||fone;
  end if;

  insert into public.clientes(id,loja_id,nome,email,telefone,cadastrado_por)
   values(chave,unidade,nome_cliente,correio,fone,autor) on conflict do nothing;
  -- Somente o próprio autor pode repetir exatamente a mesma inclusão.
  if not found and not exists(select from public.clientes c where c.loja_id=unidade and c.id=chave
    and c.cadastrado_por=autor and c.nome=nome_cliente and c.email is not distinct from correio
    and c.telefone is not distinct from fone)
  then raise unique_violation using message='Não foi possível concluir o cadastro'; end if;
 else raise check_violation;
 end if;

 -- O cursor delimita a página. A autorização é reaplicada em cada consulta.
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.nome,'contact',coalesce(c.email,c.telefone))
   || case when c.usuario_id is null then '{}'::jsonb else '{"linked":true}'::jsonb end order by c.id),'[]'::jsonb)
 into itens from (
   select c.id,c.nome,c.email,c.telefone,c.usuario_id from public.clientes c
   where c.loja_id=unidade and num_nonnulls(c.email,c.telefone)>0 and (depois is null or c.id>depois) and (chave is null or c.id=chave)
    and ((perfil->>'dono')::boolean or c.cadastrado_por=autor or exists (
     select from public.reservas r where r.loja_id=unidade and r.cliente_id=c.id and r.profissional_id=profissional))
   order by c.id limit 101
 ) c;
 if jsonb_array_length(itens)>100 then
  return jsonb_build_object('clients',itens-100,'next',itens->99->>'id');
 end if;
 return jsonb_build_object('clients',itens);
end $$;

create or replace function wv_interno.cad_servicos(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil constant jsonb:=wv_interno.meu_perfil();
 unidade constant uuid:=(perfil->>'unidade')::uuid;
 chave uuid;
 titulo text;
 minutos int;
 reais numeric;
 centavos int;
 turno jsonb;
begin
 if perfil is null then raise insufficient_privilege; end if;
 if acao='ler' and coalesce(dados,'{}'::jsonb)='{}'::jsonb then
  null;
 elsif acao in ('criar','editar') then
  if (perfil->>'dono')::boolean is not true then raise insufficient_privilege; end if;
  if jsonb_typeof(dados) is distinct from 'object' then raise check_violation; end if;
  if dados-array['id','name','min','price']<>'{}'::jsonb
     or jsonb_typeof(dados->'name') is distinct from 'string'
     or jsonb_typeof(dados->'min') is distinct from 'number'
     or jsonb_typeof(dados->'price') is distinct from 'number'
     or coalesce(dados->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or length(dados->>'name')>40 or dados->>'name' ~ '[[:cntrl:]]'
     or dados->>'min' !~ '^[0-9]{1,3}$'
  then raise check_violation; end if;
  chave:=(dados->>'id')::uuid;
  titulo:=btrim(regexp_replace(dados->>'name','[[:space:]]+',' ','g'));
  minutos:=(dados->>'min')::int;
  reais:=(dados->>'price')::numeric;
  if titulo='' or minutos not between 1 and 720 or reais<=0 or reais>=10000000 or reais<>round(reais,2)
  then raise check_violation; end if;
  centavos:=(reais*100)::int;

  -- A migração 005 bloqueia o mesmo profissional ao salvar turno.
  -- Ordenar os bloqueios também serializa as alterações do catálogo por unidade.
  perform from public.profissionais p where p.loja_id=unidade order by p.id for update;
  if acao='editar' and not exists(select from public.servicos s where s.loja_id=unidade and s.id=chave)
  then raise no_data_found; end if;
  for turno in select wv_interno.turno_atual(unidade,p.id) from public.profissionais p where p.loja_id=unidade and p.usuario_id is not null loop
   if minutos+(turno->>'prep')::int>wv_interno.menor_turno(turno)
   then raise check_violation using message='O serviço e o preparo precisam caber em todos os turnos'; end if;
  end loop;
  if exists(select from public.servicos s where s.loja_id=unidade and s.id<>chave
     and lower(btrim(regexp_replace(s.nome,'[[:space:]]+',' ','g')))=lower(titulo))
  then raise unique_violation using message='Nome de serviço já cadastrado'; end if;

  if acao='criar' then
   insert into public.servicos(id,loja_id,nome,duracao,preco)
   values(chave,unidade,titulo,minutos,centavos) on conflict do nothing;
   if not found and not exists(select from public.servicos s where s.loja_id=unidade and s.id=chave
       and s.nome=titulo and s.duracao=minutos and s.preco=centavos)
   then raise unique_violation using message='Não foi possível concluir o cadastro'; end if;
  else
   update public.servicos s set nome=titulo,duracao=minutos,preco=centavos
    where s.loja_id=unidade and s.id=chave;
  end if;
 else raise check_violation;
 end if;

 return (select jsonb_build_object('services',coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'name',s.nome,'min',s.duracao,'price',s.preco/100.0) order by s.criado_em,s.id),'[]'::jsonb))
  from public.servicos s where s.loja_id=unidade);
end $$;

create or replace function public.wv_clientes(acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.cad_clientes(acao,dados)
$$;
create or replace function public.wv_servicos(acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.cad_servicos(acao,dados)
$$;
revoke all on function public.wv_clientes(text,jsonb),public.wv_servicos(text,jsonb),
 wv_interno.cad_clientes(text,jsonb),wv_interno.cad_servicos(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_clientes(text,jsonb),public.wv_servicos(text,jsonb),
 wv_interno.cad_clientes(text,jsonb),wv_interno.cad_servicos(text,jsonb) to authenticated;
notify pgrst,'reload schema';
