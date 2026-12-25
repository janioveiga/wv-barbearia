create index if not exists movimentos_reserva_idx on wv_interno.movimentos(reserva_id);
create index if not exists ocupacoes_loja_profissional_idx on wv_interno.ocupacoes(loja_id,profissional_id);

alter policy ver on public.clientes to authenticated
    using (usuario_id=(select auth.uid()) or wv_interno.equipe(loja_id,null,true)
        or (wv_interno.equipe(loja_id) and (cadastrado_por=(select auth.uid()) or exists (
          select from public.reservas r where r.cliente_id=clientes.id
            and wv_interno.equipe(r.loja_id,r.profissional_id)))));
-- A política ver já inclui o dono. As permissões de tabela continuam revogadas.
drop policy gerenciar on public.servicos;
create policy cadastrar on public.servicos for insert to authenticated
    with check (wv_interno.equipe(loja_id,null,true));
create policy editar on public.servicos for update to authenticated
    using (wv_interno.equipe(loja_id,null,true))
    with check (wv_interno.equipe(loja_id,null,true));
create policy remover on public.servicos for delete to authenticated
    using (wv_interno.equipe(loja_id,null,true));
