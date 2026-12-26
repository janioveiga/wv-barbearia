-- Quem já confirmou um segundo fator só lê o perfil com uma sessão de nível 2.
-- Não altera contas, fatores ou dados da loja.
create or replace function wv_interno.meu_perfil() returns jsonb
language sql stable security definer set search_path='' as $$
 select (select jsonb_build_object('unidade',p.loja_id,'profissional',p.id,'nome',p.nome,'dono',p.dono)
   from public.profissionais p join auth.users u on u.id=p.usuario_id
   where p.usuario_id=auth.uid() and u.email_confirmed_at is not null
   and (auth.jwt()->>'aal'='aal2' or not exists(
     select from auth.mfa_factors f where f.user_id=u.id and f.status='verified')))
$$;
revoke all on function wv_interno.meu_perfil() from public,anon;
grant execute on function wv_interno.meu_perfil() to authenticated;
