-- Piloto. Aplicar após banco.sql. Só o servidor do webhook confirma o remetente.
begin;
create table if not exists wv_interno.desafios_whatsapp(
 profissional_id uuid primary key references public.profissionais(id) on delete cascade,
 criado_em timestamptz not null default clock_timestamp(),
 destino bytea unique,
 resumo bytea,
 sal uuid,
 erros integer not null default 0 check(erros between 0 and 5),
 check(num_nonnulls(destino,resumo,sal) in (0,3))
);
alter table wv_interno.desafios_whatsapp enable row level security;
revoke all on wv_interno.desafios_whatsapp from public,anon,authenticated,service_role;

-- Registrar apenas o profissional, a unidade e a operação. O servidor pode não ter sessão pessoal.
create or replace function wv_interno.auditar_numero() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 linha wv_interno.numeros_equipe%rowtype;
begin
 if tg_op='DELETE' then linha:=old;else linha:=new;end if;
 insert into wv_interno.auditoria(loja_id,autor,origem,acao,registro)
 values(linha.loja_id,auth.uid(),tg_table_name,tg_op,linha.profissional_id);
 return null;
end $$;
revoke all on function wv_interno.auditar_numero() from public,anon,authenticated,service_role;
create or replace trigger auditar_numero after insert or update or delete on wv_interno.numeros_equipe
 for each row execute function wv_interno.auditar_numero();

-- A troca ou saída da pessoa não transfere o acesso ao sucessor.
create or replace function wv_interno.remover_whatsapp() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from wv_interno.desafios_whatsapp where profissional_id=old.id;
 delete from wv_interno.numeros_equipe where profissional_id=old.id;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function wv_interno.remover_whatsapp() from public,anon,authenticated,service_role;
create or replace trigger retirar_whatsapp before update of usuario_id on public.profissionais
 for each row when(old.usuario_id is distinct from new.usuario_id) execute function wv_interno.remover_whatsapp();
create or replace trigger apagar_whatsapp before delete on public.profissionais
 for each row execute function wv_interno.remover_whatsapp();

create or replace function wv_interno.meu_whatsapp(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 perfil jsonb;
 prof uuid;
 vinculado text;
 numero text:=dados->>'telefone';
 alvo bytea;
 segredo text;
 sal_novo uuid;
 estado jsonb;
begin
 if auth.uid() is null or auth.jwt()->>'aal' is distinct from 'aal2' then raise insufficient_privilege;end if;
 perfil:=wv_interno.meu_perfil();
 prof:=(perfil->>'profissional')::uuid;
 -- Tanto a emissão como a confirmação travam primeiro o profissional.
 perform from public.profissionais p where p.id=prof and p.loja_id=(perfil->>'unidade')::uuid
  and p.usuario_id=auth.uid() for update;
 if not found then raise insufficient_privilege;end if;
 select n.telefone into vinculado from wv_interno.numeros_equipe n where n.profissional_id=prof;
 if acao='iniciar' then
  if jsonb_typeof(dados->'telefone') is distinct from 'string' or dados-'telefone'<>'{}'::jsonb
   or numero !~ '^55[1-9]{2}[0-9]{8,9}$' then raise invalid_parameter_value;end if;
  alvo:=sha256(convert_to(numero,'UTF8'));
  if vinculado is not null or exists(select from wv_interno.numeros_equipe where telefone=numero)
   or exists(select from wv_interno.desafios_whatsapp where profissional_id=prof
     and criado_em>clock_timestamp()-interval '1 minute')
  then raise check_violation;end if;
  delete from wv_interno.desafios_whatsapp where destino=alvo and criado_em<=clock_timestamp()-interval '5 minutes';
  -- Usar 48 bits aleatórios do UUID, sem armazenar o código em claro.
  segredo:=lpad(((('x'||left(replace(gen_random_uuid()::text,'-',''),12))::bit(48)::bigint)%100000000)::text,8,'0');
  sal_novo:=gen_random_uuid();
  insert into wv_interno.desafios_whatsapp(profissional_id,destino,resumo,sal)
   values(prof,alvo,sha256(convert_to(sal_novo::text||segredo,'UTF8')),sal_novo)
  on conflict(profissional_id) do update set destino=excluded.destino,resumo=excluded.resumo,
   sal=excluded.sal,erros=0,criado_em=excluded.criado_em;
 elsif acao in ('ler','cancelar','revogar') and dados='{}'::jsonb then
  if acao='revogar' then
   delete from wv_interno.numeros_equipe where profissional_id=prof;
   vinculado:=null;
  end if;
  -- Manter apenas o horário para que cancelar e revogar não reiniciem o limite.
  update wv_interno.desafios_whatsapp set destino=null,resumo=null,sal=null
   where profissional_id=prof and destino is not null
    and (acao<>'ler' or criado_em<=clock_timestamp()-interval '5 minutes');
 else raise invalid_parameter_value;
 end if;
 estado:=jsonb_build_object('ativo',vinculado is not null,'final',right(vinculado,4),
  'pendente',exists(select from wv_interno.desafios_whatsapp where profissional_id=prof
      and destino is not null and criado_em>clock_timestamp()-interval '5 minutes'));
 if segredo is not null then return estado||jsonb_build_object('codigo',segredo);end if;
 return estado;
exception when unique_violation then raise check_violation;
end $$;

create or replace function wv_interno.confirmar_whatsapp(telefone text,codigo text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 alvo bytea:=sha256(convert_to(telefone,'UTF8'));
 prof uuid;
 unidade uuid;
 desafio wv_interno.desafios_whatsapp%rowtype;
begin
 if telefone is null or telefone!~'^55[1-9]{2}[0-9]{8,9}$'
    or codigo is null or codigo!~'^[0-9]{8}$' then return false;end if;
 select p.id,p.loja_id into prof,unidade
 from wv_interno.desafios_whatsapp d join public.profissionais p on p.id=d.profissional_id
 join auth.users u on u.id=p.usuario_id and u.email_confirmed_at is not null
 where d.destino=alvo for update of p;
 if not found then return false;end if;
 select * into desafio from wv_interno.desafios_whatsapp where profissional_id=prof and destino=alvo for update;
 if not found then return false;end if;
 if desafio.criado_em<=clock_timestamp()-interval '5 minutes' then
  delete from wv_interno.desafios_whatsapp where profissional_id=prof;
  return false;
 end if;
 if desafio.resumo is distinct from sha256(convert_to(desafio.sal::text||codigo,'UTF8')) then
  update wv_interno.desafios_whatsapp set erros=erros+1,
   destino=case when erros<4 then destino end,resumo=case when erros<4 then resumo end,
   sal=case when erros<4 then sal end where profissional_id=prof;
  return false;
 end if;
 update wv_interno.desafios_whatsapp set destino=null,resumo=null,sal=null where profissional_id=prof;
 insert into wv_interno.numeros_equipe(telefone,loja_id,profissional_id)
  values($1,unidade,prof) on conflict do nothing;
 return found;
end $$;

create or replace function public.wv_meu_whatsapp(acao text,dados jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.meu_whatsapp(acao,dados)
$$;
create or replace function public.wv_confirmar_whatsapp(telefone text,codigo text)
returns boolean language sql security invoker set search_path='' as $$
 select wv_interno.confirmar_whatsapp(telefone,codigo)
$$;
revoke all on function public.wv_meu_whatsapp(text,jsonb),wv_interno.meu_whatsapp(text,jsonb),
 public.wv_confirmar_whatsapp(text,text),wv_interno.confirmar_whatsapp(text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.wv_meu_whatsapp(text,jsonb),wv_interno.meu_whatsapp(text,jsonb) to authenticated;
grant execute on function public.wv_confirmar_whatsapp(text,text),wv_interno.confirmar_whatsapp(text,text) to service_role;
notify pgrst,'reload schema';
commit;
