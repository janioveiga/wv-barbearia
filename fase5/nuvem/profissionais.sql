-- Após agenda.sql. Apenas o dono de uma única unidade pode gerir a equipe.
create table if not exists wv_interno.eventos_equipe (
 loja_id uuid not null,
 profissional_id uuid not null,
 autor uuid not null,
 acao text not null check (acao in ('criar','renomear')),
 instante timestamptz not null default clock_timestamp()
);
revoke all on wv_interno.eventos_equipe from public,anon,authenticated;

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
    ||case when dias=1 then jsonb_build_object('appointments',coalesce(a.agenda,'[]'::jsonb)) else '{}'::jsonb end
    order by p.dono desc,p.nome,p.id))
   from public.profissionais p left join producao a on a.profissional_id=p.id
   left join caixa b on b.profissional_id=p.id where p.loja_id=unidade
  );
 else raise check_violation using message='Operação inválida';
 end case;

 if acao in ('criar','renomear') then
  if jsonb_typeof(dados->'name')<>'string' or length(dados->>'name')>50
    or dados->>'name' ~ '[[:cntrl:]<>]' or dados->>'name' !~ '[[:alpha:]À-ÖØ-öø-ÿ]'
  then raise check_violation using message='Confira o nome'; end if;
  titulo:=btrim(regexp_replace(dados->>'name','[[:space:]]+',' ','g'));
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
   if (select count(*) from public.profissionais where loja_id=unidade)>=3
   then raise unique_violation using message='Equipe completa'; end if;
   -- Bloquear a conta evita que duas unidades a cadastrem ao mesmo tempo.
   select u.id into strict conta from auth.users u where lower(btrim(u.email))=correio
    and u.email_confirmed_at is not null for update;
   if exists(select from public.profissionais p where p.usuario_id=conta)
   then raise unique_violation using message='Vínculo indisponível'; end if;
   insert into public.profissionais(loja_id,usuario_id,nome,dono)
    values(unidade,conta,titulo,false) returning id into alvo;
  else
   alvo:=(dados->>'id')::uuid;
   update public.profissionais set nome=titulo where id=alvo and loja_id=unidade;
   if not found then raise insufficient_privilege; end if;
  end if;
  insert into wv_interno.eventos_equipe(loja_id,profissional_id,autor,acao)
   values(unidade,alvo,auth.uid(),acao);
 end if;
 return (select jsonb_build_object('professionals',jsonb_agg(
   jsonb_build_object('id',p.id,'name',p.nome,'owner',p.dono) order by p.dono desc,p.nome,p.id))
   from public.profissionais p where p.loja_id=unidade);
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
notify pgrst,'reload schema';
