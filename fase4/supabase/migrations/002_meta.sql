-- Aplicável também a volumes da primeira demonstração. Não altera metas já salvas.
alter table public.metas enable row level security;
alter policy gerenciar on public.metas to authenticated
    using (wv_interno.equipe(loja_id,null,true))
    with check (wv_interno.equipe(loja_id,null,true));
grant update(valor) on public.metas to authenticated;
