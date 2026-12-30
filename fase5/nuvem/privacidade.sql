-- Aplicar após contatos.sql. O operador autorizado trata a fila fora do painel público.
begin;
create table if not exists wv_interno.pedidos_privacidade(
 id uuid primary key default gen_random_uuid(),
 loja_id uuid not null,
 cliente_id uuid not null,
 tipo text not null check(tipo in ('acesso','correcao','exclusao','portabilidade','revogacao','oposicao','informacoes','bloqueio')),
 criado_em timestamptz not null default clock_timestamp(),
 concluido_em timestamptz,
 resultado text check(resultado in ('atendido','parcial','negado')),
 check ((concluido_em is null)=(resultado is null) and concluido_em>=criado_em)
);
alter table wv_interno.pedidos_privacidade enable row level security;
revoke all on wv_interno.pedidos_privacidade from public,anon,authenticated;
create unique index if not exists pedido_aberto on wv_interno.pedidos_privacidade(loja_id,cliente_id,tipo) where concluido_em is null;
create or replace function wv_interno.pedir_privacidade(categoria text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 perfil constant jsonb:=wv_interno.perfil_cliente();
 unidade constant uuid:=(perfil->>'unidade')::uuid;
 cliente constant uuid:=(perfil->>'cliente')::uuid;
 protocolo uuid;
begin
 if categoria is null or categoria not in ('acesso','correcao','exclusao','portabilidade','revogacao','oposicao','informacoes','bloqueio')
 then raise invalid_parameter_value; end if;
 perform 1 from public.clientes c join auth.users u on u.id=c.usuario_id
 where c.loja_id=unidade and c.id=cliente and u.id=auth.uid() and u.email_confirmed_at is not null
 for update of c;
 if not found then raise insufficient_privilege; end if;
 select id into protocolo from wv_interno.pedidos_privacidade
 where loja_id=unidade and cliente_id=cliente and tipo=categoria and concluido_em is null;
 if not found then
  insert into wv_interno.pedidos_privacidade(loja_id,cliente_id,tipo)
  values(unidade,cliente,categoria) returning id into protocolo;
 end if;
 return protocolo;
end $$;
create or replace function public.wv_solicitar_privacidade(tipo text) returns uuid
language sql security invoker set search_path='' as $$
 select wv_interno.pedir_privacidade(tipo)
$$;
revoke all on function public.wv_solicitar_privacidade(text),wv_interno.pedir_privacidade(text) from public,anon,authenticated;
grant execute on function public.wv_solicitar_privacidade(text),wv_interno.pedir_privacidade(text) to authenticated;
notify pgrst,'reload schema';
commit;
