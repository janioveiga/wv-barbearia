-- Após agenda.sql. Apenas o dono de uma única unidade pode gerir a equipe.
create table if not exists wv_interno.eventos_equipe (
 loja_id uuid not null,
 profissional_id uuid not null,
 autor uuid not null,
 acao text not null,
 instante timestamptz not null default clock_timestamp()
);
revoke all on wv_interno.eventos_equipe from public,anon,authenticated;

alter table wv_interno.eventos_equipe
 drop constraint if exists eventos_equipe_acao_check,
 add constraint eventos_equipe_acao_check check (acao in ('criar','renomear','revogar','aceitar','recusar')),
 add column if not exists convite_id uuid;

-- Ao revogar, preservar o profissional para as reservas e o histórico financeiro.
alter table public.profissionais alter column usuario_id drop not null;
create table if not exists wv_interno.convites_equipe(
 id uuid primary key default gen_random_uuid(),
 loja_id uuid not null references public.lojas,
 usuario_id uuid not null unique,
 emissor uuid not null,
 nome text not null,
 contato bytea not null,
 expira_em timestamptz not null default clock_timestamp()+interval '24 hours'
);
revoke all on wv_interno.convites_equipe from public,anon,authenticated;
create index if not exists convites_equipe_loja on wv_interno.convites_equipe(loja_id);

create or replace function wv_interno.profissionais(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 perfil jsonb;
 unidade uuid;
 alvo uuid;
 conta uuid;
 titulo text;
 correio text;
 dia date;
 dias integer;
begin
 perfil:=wv_interno.meu_perfil();
 if (perfil->>'dono')::boolean is not true then raise insufficient_privilege; end if;
 unidade:=(perfil->>'unidade')::uuid;
 case acao
 when 'ler' then perform wv_interno.validar_agenda(dados,'{}');
 when 'criar' then perform wv_interno.validar_agenda(dados,array['name','email']);
 when 'revogar' then perform wv_interno.validar_agenda(dados,array['id']);
 when 'renomear' then perform wv_interno.validar_agenda(dados,array['id','name']);
 when 'resumo' then
  perform wv_interno.validar_agenda(dados,array['date','days']);
  if dados->'days' is null or jsonb_typeof(dados->'days')<>'number'
    or dados->>'days' !~ '^([1-9]|[12][0-9]|3[01])$'
  then raise check_violation using message='Confira o intervalo'; end if;
  dia:=(dados->>'date')::date;
  dias:=(dados->>'days')::int;
  -- A produção segue o horário da reserva. O caixa segue o recebimento efetivo.
  return (
   with producao as (
    select r.profissional_id,
     count(*) filter(where r.status='concluido') as realizados,
     sum(r.preco) filter(where r.status='concluido')/100.0 as faturado,
     sum(r.preco) filter(where r.status='concluido' and pago.reserva_id is null)/100.0 as pendente_caixa,
     count(*) filter(where r.status='falta') as faltas,
     count(*) filter(where r.status='cancelado') as cancelados,
     count(*) filter(where r.status in ('agendado','iniciado')) as pendentes,
     jsonb_agg(jsonb_build_object('time',to_char(r.inicio,'HH24:MI'),
      'client',c.nome,'service',s.nome,'status',r.status) order by r.inicio,r.id)
      filter(where dias=1) as agenda
    from public.reservas r
    left join public.recebimentos pago on pago.reserva_id=r.id
    left join public.clientes c on dias=1 and c.loja_id=r.loja_id and c.id=r.cliente_id
    left join public.servicos s on dias=1 and s.loja_id=r.loja_id and s.id=r.servico_id
    where r.loja_id=unidade and r.inicio>=dia and r.inicio<dia+dias
    group by r.profissional_id
   ), caixa as (
    select r.profissional_id,sum(r.preco)/100.0 as total
    from public.reservas r join public.recebimentos pg on pg.reserva_id=r.id
    where r.loja_id=unidade and r.status='concluido' and pg.recebido_em>=dia and pg.recebido_em<dia+dias
    group by r.profissional_id
   )
   select jsonb_build_object(
    'expenses',coalesce((
     select jsonb_agg(jsonb_build_object('id',d.id,'item',d.descricao,'category',d.categoria,
       'amount',d.valor/100.0,'date',d.data) order by d.data desc,d.id)
     from public.despesas d where d.loja_id=unidade and d.data>=dia and d.data<dia+dias
    ),'[]'::jsonb),
    'rows',jsonb_agg(
    jsonb_build_object('id',p.id,'name',p.nome,'completed',coalesce(a.realizados,0),
     'billed',coalesce(a.faturado,0),'unpaid',coalesce(a.pendente_caixa,0),
     'missed',coalesce(a.faltas,0),'cancelled',coalesce(a.cancelados,0),
     'scheduled',coalesce(a.pendentes,0),'revenue',coalesce(b.total,0))
    ||case when p.usuario_id is null then '{"active":false}'::jsonb else '{}'::jsonb end
    ||case when dias=1 then jsonb_build_object('appointments',coalesce(a.agenda,'[]'::jsonb)) else '{}'::jsonb end
    order by p.dono desc,p.nome,p.id))
   from public.profissionais p left join producao a on a.profissional_id=p.id
   left join caixa b on b.profissional_id=p.id where p.loja_id=unidade
    and (p.usuario_id is not null or a.profissional_id is not null or b.profissional_id is not null)
  );
 else raise check_violation using message='Operação inválida';
 end case;

 if acao in ('criar','renomear') then
  if jsonb_typeof(dados->'name')<>'string' or length(dados->>'name')>50
    or dados->>'name' ~ '[[:cntrl:]<>]' or dados->>'name' !~ '[[:alpha:]À-ÖØ-öø-ÿ]'
  then raise check_violation using message='Confira o nome'; end if;
  titulo:=btrim(regexp_replace(dados->>'name','[[:space:]]+',' ','g'));
 end if;
 if acao in ('criar','renomear','revogar') then
  -- Bloquear a loja antes de contar, para serializar duas admissões na última vaga.
  perform from public.lojas where id=unidade for update;
  perform from public.profissionais p where p.id=(perfil->>'profissional')::uuid
   and p.usuario_id=auth.uid() and p.loja_id=unidade and p.dono for share;
  if not found then raise insufficient_privilege; end if;
  if acao='criar' then
   correio:=lower(btrim(dados->>'email'));
   if jsonb_typeof(dados->'email')<>'string' or length(correio)>254 or length(split_part(correio,'@',1))>64
    or correio !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   then raise check_violation using message='Confira o e-mail'; end if;
   delete from wv_interno.convites_equipe where loja_id=unidade and expira_em<=clock_timestamp();
   if (select count(*) from public.profissionais where loja_id=unidade and usuario_id is not null)
     +(select count(*) from wv_interno.convites_equipe where loja_id=unidade)>=3
   then raise unique_violation using message='Equipe completa'; end if;
   -- Bloquear a conta evita que duas unidades a cadastrem ao mesmo tempo.
   select u.id into strict conta from auth.users u where lower(btrim(u.email))=correio
    and u.email_confirmed_at is not null for update;
   if exists(select from public.profissionais p where p.usuario_id=conta)
   then raise unique_violation using message='Vínculo indisponível'; end if;
   delete from wv_interno.convites_equipe where usuario_id=conta and expira_em<=clock_timestamp();
   if exists(select from wv_interno.convites_equipe where usuario_id=conta) then
    raise unique_violation using message='Vínculo indisponível';
   end if;
   insert into wv_interno.convites_equipe(loja_id,usuario_id,emissor,nome,contato)
    values(unidade,conta,auth.uid(),titulo,sha256(convert_to(correio,'UTF8'))) returning id into alvo;
  elsif acao='revogar' then
   alvo:=(dados->>'id')::uuid;
   delete from wv_interno.convites_equipe where id=alvo and loja_id=unidade;
   if not found then
    update public.profissionais set usuario_id=null
    where id=alvo and loja_id=unidade and not dono and usuario_id is not null;
    if not found then raise insufficient_privilege; end if;
   end if;
  else
   alvo:=(dados->>'id')::uuid;
   update public.profissionais set nome=titulo where id=alvo and loja_id=unidade and usuario_id is not null;
   if not found then raise insufficient_privilege; end if;
  end if;
  insert into wv_interno.eventos_equipe(loja_id,profissional_id,autor,acao)
   values(unidade,alvo,auth.uid(),acao);
 end if;
 return (select jsonb_build_object('professionals',jsonb_agg(
   jsonb_build_object('id',p.id,'name',p.nome,'owner',p.dono,'pending',p.pendente)
   order by p.dono desc,p.pendente,p.nome,p.id))
   from (
    select id,nome,dono,false as pendente from public.profissionais where loja_id=unidade and usuario_id is not null
    union all
    select id,nome,false,true from wv_interno.convites_equipe where loja_id=unidade and expira_em>clock_timestamp()
   ) p);
exception
 when cardinality_violation then raise insufficient_privilege;
 when no_data_found or too_many_rows then raise check_violation using message='Conta indisponível';
 when invalid_datetime_format or datetime_field_overflow then raise check_violation using message='Data inválida';
end $$;

create or replace function public.wv_profissionais(acao text,dados jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.profissionais(acao,dados)
$$;
revoke all on function public.wv_profissionais(text,jsonb),wv_interno.profissionais(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_profissionais(text,jsonb),wv_interno.profissionais(text,jsonb) to authenticated;
-- A identidade vem da sessão. Só se aceita a versão do convite que a pessoa revisou.
create or replace function wv_interno.convite_equipe(acao text,convite uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 conta uuid:=auth.uid();
 pedido wv_interno.convites_equipe%rowtype;
 alvo uuid;
begin
 if conta is null then raise insufficient_privilege; end if;
 if acao='ler' then
  return (select jsonb_build_object('id',c.id,'shop',l.nome,'name',c.nome)
   from wv_interno.convites_equipe c join public.lojas l on l.id=c.loja_id
   join auth.users u on u.id=c.usuario_id
   join public.profissionais p on p.loja_id=c.loja_id and p.usuario_id=c.emissor and p.dono
   join auth.users a on a.id=c.emissor and a.email_confirmed_at is not null
   where c.usuario_id=conta and c.expira_em>clock_timestamp() and u.email_confirmed_at is not null
    and c.contato=sha256(convert_to(lower(btrim(u.email)),'UTF8')));
 end if;
 if acao is null or acao not in ('aceitar','recusar') then raise check_violation; end if;
 select * into pedido from wv_interno.convites_equipe where id=convite and usuario_id=conta;
 if not found then raise insufficient_privilege; end if;
 -- Mesma ordem de bloqueio da emissão, inclusive se o dono cancelar durante a revisão.
 perform from public.lojas where id=pedido.loja_id for update;
 perform from public.profissionais p join auth.users a on a.id=p.usuario_id
  where p.loja_id=pedido.loja_id and p.usuario_id=pedido.emissor and p.dono
   and a.email_confirmed_at is not null for share of p,a;
 if not found then raise insufficient_privilege; end if;
 perform from auth.users u where u.id=conta and u.email_confirmed_at is not null
   and pedido.contato=sha256(convert_to(lower(btrim(u.email)),'UTF8')) for update;
 if not found then raise insufficient_privilege; end if;
 delete from wv_interno.convites_equipe where id=convite and usuario_id=conta and expira_em>clock_timestamp();
 if not found then raise insufficient_privilege; end if;
 if acao='aceitar' then
  if exists(select from public.profissionais where usuario_id=conta)
    or (select count(*) from public.profissionais where loja_id=pedido.loja_id and usuario_id is not null)>=3
  then raise insufficient_privilege; end if;
  insert into public.profissionais(loja_id,usuario_id,nome,dono)
   values(pedido.loja_id,conta,pedido.nome,false) returning id into alvo;
 end if;
 insert into wv_interno.eventos_equipe(loja_id,profissional_id,autor,acao,convite_id)
 values(pedido.loja_id,coalesce(alvo,convite),conta,acao,convite);
 return jsonb_build_object('accepted',acao='aceitar');
end $$;
create or replace function public.wv_convite_equipe(acao text,convite uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.convite_equipe(acao,convite)
$$;
revoke all on function public.wv_convite_equipe(text,uuid),wv_interno.convite_equipe(text,uuid) from public,anon,authenticated;
grant execute on function public.wv_convite_equipe(text,uuid),wv_interno.convite_equipe(text,uuid) to authenticated;
notify pgrst,'reload schema';
