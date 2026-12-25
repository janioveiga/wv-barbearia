-- Teste administrativo com identidade de aplicação simulada. Não cria conta.
begin;
do $$
declare
 unidade uuid:=gen_random_uuid();
 pessoa uuid:=gen_random_uuid();
 profissional uuid:=gen_random_uuid();
 turno jsonb:='{"start":540,"end":1140,"prep":19,"step":10,"lead":0,"cancel":2}';
begin
 insert into public.lojas(id,nome) values(unidade,'Teste transitório');
 insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 values(profissional,unidade,pessoa,'Teste transitório',true);
 perform set_config('request.jwt.claim.sub',pessoa::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',pessoa,'role','authenticated')::text,true);
 perform wv_interno.salvar_turno(unidade,profissional,turno);
 if wv_interno.ler_turno(unidade,profissional) is distinct from turno then
  raise exception 'Leitura divergente';
 end if;
 if public.wv_meu_perfil() is not null then raise exception 'Vínculo sem conta'; end if;
end $$;
select count(*) as turnos_transitorios from wv_interno.turnos where dados->>'prep'='19';
rollback;
