-- Camada adicional exclusiva do projeto de teste na nuvem.
-- A conta autenticada pode usar somente as funções do piloto de turnos.
revoke all on public.lojas,public.profissionais,public.clientes,public.servicos,public.reservas,
 public.historico,public.recebimentos,public.despesas,public.metas,public.relatorio_diario
 from public,anon,authenticated;
revoke all on function public.vincular_cliente(uuid),public.atualizar_contato(uuid,text)
 from public,anon,authenticated;
revoke all on all functions in schema wv_interno from public,anon,authenticated;


-- Um único vínculo por conta neste piloto. Em caso de ambiguidade, não escolher por conta própria.
create function wv_interno.meu_perfil() returns jsonb
language sql stable security definer set search_path='' as $$
 select (select jsonb_build_object('unidade',p.loja_id,'profissional',p.id,'nome',p.nome,'dono',p.dono)
   from public.profissionais p join auth.users u on u.id=p.usuario_id
   where p.usuario_id=auth.uid() and u.email_confirmed_at is not null)
$$;
create function public.wv_meu_perfil() returns jsonb
language sql stable security invoker set search_path='' as $$
 select wv_interno.meu_perfil()
$$;
revoke all on function public.wv_meu_perfil(),wv_interno.meu_perfil() from public,anon,authenticated;
grant execute on function public.wv_meu_perfil(),wv_interno.meu_perfil() to authenticated;

-- A confirmação também é obrigatória quando a chamada não passa pela tela.
create function wv_interno.piloto_turno(unidade uuid,profissional uuid,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil jsonb:=wv_interno.meu_perfil();
begin
 if perfil is null or unidade is null or profissional is null
    or (perfil->>'unidade')::uuid is distinct from unidade
    or (perfil->>'profissional')::uuid is distinct from profissional
 then raise insufficient_privilege; end if;
 if dados is null then return wv_interno.ler_turno(unidade,profissional); end if;
 return wv_interno.salvar_turno(unidade,profissional,dados);
end $$;
revoke all on function wv_interno.piloto_turno(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function wv_interno.piloto_turno(uuid,uuid,jsonb) to authenticated;
create or replace function public.wv_turno(unidade uuid, profissional uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.piloto_turno(unidade,profissional,null)
$$;
create or replace function public.wv_salvar_turno(unidade uuid, profissional uuid,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.piloto_turno(unidade,profissional,coalesce(dados,'{}'::jsonb))
$$;
notify pgrst,'reload schema';
