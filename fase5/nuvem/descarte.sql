-- Executar uma vez após privacidade.sql. Sem rotina pública de exclusão.
begin;
alter table public.clientes add column descartado_em timestamptz;
alter table public.clientes add constraint contato_ou_descarte check (
 (descartado_em is null and num_nonnulls(email,telefone)>=1)
 or (descartado_em is not null and nome='Cadastro removido'
     and num_nonnulls(email,telefone,usuario_id,cadastrado_por)=0)
);
-- Interromper em esquemas divergentes em vez de retirar outra proteção.
do $$
begin
 if not exists(select from pg_catalog.pg_constraint where conrelid='public.clientes'::regclass
  and conname='clientes_check' and pg_get_expr(conbin,conrelid)='(num_nonnulls(email, telefone) >= 1)')
 then raise exception 'Confira a regra de contato da versão anterior';end if;
end $$;
alter table public.clientes drop constraint clientes_check;

create function wv_interno.proteger_descarte() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='clientes' then
  if old.descartado_em is not null then raise check_violation using message='Ficha removida';end if;
 else
  perform from public.clientes where loja_id=new.loja_id and id=new.cliente_id and descartado_em is null for update;
  if not found then raise check_violation using message='Ficha indisponível';end if;
 end if;
 return new;
end $$;
revoke all on function wv_interno.proteger_descarte() from public,anon,authenticated;
create trigger proteger_descarte before update on public.clientes for each row execute function wv_interno.proteger_descarte();
create trigger proteger_descarte before insert or update on public.reservas for each row execute function wv_interno.proteger_descarte();

-- Somente operador administrativo, após conferência humana do pedido e das obrigações de guarda.
create function wv_interno.descartar_ficha(unidade uuid,ficha uuid,protocolo uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform from public.clientes where id=ficha and loja_id=unidade and descartado_em is null for update;
 if not found then raise insufficient_privilege;end if;
 perform from wv_interno.pedidos_privacidade where id=protocolo and loja_id=unidade and cliente_id=ficha
  and tipo='exclusao' and concluido_em is null for update;
 if not found then raise insufficient_privilege;end if;
 if exists(select from wv_interno.pedidos_privacidade where loja_id=unidade and cliente_id=ficha
    and concluido_em is null and id<>protocolo)
 or exists(select from public.reservas r where r.loja_id=unidade and r.cliente_id=ficha and
   (r.status in ('agendado','iniciado') or (r.status='concluido' and not exists(
     select from public.recebimentos p where p.reserva_id=r.id))))
 then raise check_violation using message='Confira outros pedidos, reservas e pagamentos pendentes';end if;
 update public.clientes set nome='Cadastro removido',email=null,telefone=null,usuario_id=null,
  cadastrado_por=null,descartado_em=clock_timestamp() where loja_id=unidade and id=ficha;
 -- Manter o protocolo aberto até a revisão dos demais sistemas, inclusive autenticação.
end $$;
revoke all on function wv_interno.descartar_ficha(uuid,uuid,uuid) from public,anon,authenticated;
commit;
