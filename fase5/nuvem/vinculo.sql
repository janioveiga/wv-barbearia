-- Após o piloto da equipe. Sem acesso direto às tabelas pelo aplicativo.
create table if not exists wv_interno.convites (
 cliente_id uuid primary key,
 loja_id uuid not null,
 emissor uuid not null,
 resumo bytea unique not null,
 expira_em timestamptz not null,
 foreign key (loja_id,cliente_id) references public.clientes(loja_id,id) on delete cascade
);
create table if not exists wv_interno.eventos_vinculo (
 loja_id uuid not null,
 cliente_id uuid not null,
 autor uuid not null,
 acao text not null check (acao in ('convite','vinculo')),
 instante timestamptz not null default clock_timestamp()
);
revoke all on wv_interno.convites,wv_interno.eventos_vinculo from public,anon,authenticated;

-- Ao trocar o endereço ou associar uma conta, invalidar o convite na própria transação.
create or replace function wv_interno.invalidar_convite()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from wv_interno.convites where cliente_id=old.id;
 return new;
end $$;
revoke all on function wv_interno.invalidar_convite() from public,anon,authenticated;
create or replace trigger invalidar_convite after update on public.clientes
 for each row when (old.email is distinct from new.email or old.usuario_id is distinct from new.usuario_id)
 execute function wv_interno.invalidar_convite();

create or replace function wv_interno.convite(cliente uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil jsonb:=wv_interno.meu_perfil();
 unidade uuid:=(perfil->>'unidade')::uuid;
 codigo uuid:=gen_random_uuid();
begin
 if (perfil->>'dono')::boolean is not true then raise insufficient_privilege; end if;
 perform from public.clientes c where c.id=cliente and c.loja_id=unidade
    and c.email is not null and c.usuario_id is null for update;
 if not found then raise insufficient_privilege; end if;
 insert into wv_interno.convites(cliente_id,loja_id,emissor,resumo,expira_em)
 values(cliente,unidade,auth.uid(),sha256(uuid_send(codigo)),clock_timestamp()+interval '15 minutes')
 on conflict (cliente_id) do update set emissor=excluded.emissor,resumo=excluded.resumo,expira_em=excluded.expira_em;
 insert into wv_interno.eventos_vinculo(loja_id,cliente_id,autor,acao)
 values(unidade,cliente,auth.uid(),'convite');
 return jsonb_build_object('code',codigo,'minutes',15);
exception when cardinality_violation then raise insufficient_privilege;
end $$;

create or replace function wv_interno.aceitar_convite(codigo uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 conta uuid:=auth.uid();
 chave bytea:=sha256(uuid_send(codigo));
 convite wv_interno.convites%rowtype;
begin
 select * into convite from wv_interno.convites where resumo=chave;
 if not found or conta is null then raise insufficient_privilege; end if;
 -- Serializar aceitações da mesma conta, inclusive entre unidades.
 perform pg_advisory_xact_lock(hashtextextended(conta::text,42));
 -- Ordem de bloqueio igual à emissão e à troca de e-mail. Conferir novamente
 -- após a espera para não usar um convite que já foi substituído ou consumido.
 perform from public.clientes c join auth.users u on u.id=conta
 where c.id=convite.cliente_id and c.loja_id=convite.loja_id and c.usuario_id is null
   and c.email=lower(btrim(u.email)) and u.email_confirmed_at is not null for update of c;
 if not found or exists(select from public.clientes where usuario_id=conta)
 then raise insufficient_privilege; end if;
 perform from wv_interno.convites v
 join public.profissionais p on p.loja_id=v.loja_id and p.usuario_id=v.emissor
 join auth.users u on u.id=p.usuario_id
 where v.cliente_id=convite.cliente_id and v.resumo=chave and v.expira_em>clock_timestamp()
   and p.dono and u.email_confirmed_at is not null for share of p;
 if not found then raise insufficient_privilege; end if;
 update public.clientes set usuario_id=conta where id=convite.cliente_id;
 insert into wv_interno.eventos_vinculo(loja_id,cliente_id,autor,acao)
 values(convite.loja_id,convite.cliente_id,conta,'vinculo');
 return '{"linked":true}'::jsonb;
exception when unique_violation then raise insufficient_privilege;
end $$;

create or replace function public.wv_convite(cliente uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.convite(cliente)
$$;
create or replace function public.wv_aceitar_convite(codigo uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.aceitar_convite(codigo)
$$;
revoke all on function public.wv_convite(uuid),public.wv_aceitar_convite(uuid),
 wv_interno.convite(uuid),wv_interno.aceitar_convite(uuid) from public,anon,authenticated;
grant execute on function public.wv_convite(uuid),public.wv_aceitar_convite(uuid),
 wv_interno.convite(uuid),wv_interno.aceitar_convite(uuid) to authenticated;
notify pgrst,'reload schema';
