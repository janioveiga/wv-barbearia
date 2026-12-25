-- Após agenda.sql. Apenas contas já vinculadas a um único cadastro no piloto.
create or replace function wv_interno.perfil_cliente()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare perfil jsonb;
begin
 select jsonb_build_object('unidade',c.loja_id,'cliente',c.id) into strict perfil
 from public.clientes c join auth.users u on u.id=c.usuario_id
 where c.usuario_id=auth.uid() and u.email_confirmed_at is not null;
 return perfil;
exception when no_data_found or too_many_rows then raise insufficient_privilege;
end $$;
revoke all on function wv_interno.perfil_cliente() from public,anon,authenticated;

create or replace function wv_interno.autoatendimento(acao text,dados jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 perfil jsonb:=wv_interno.perfil_cliente();
 unidade uuid:=(perfil->>'unidade')::uuid;
 pessoa uuid:=(perfil->>'cliente')::uuid;
 campos text[];
 formato constant text:='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
 agora timestamp:=wv_interno.agora_loja();
 instante timestamptz;
 chave uuid;
 escolhido uuid;
 candidato uuid;
 servico uuid;
 anterior public.reservas%rowtype;
 atual public.reservas%rowtype;
 conflito boolean:=false;
begin
 case acao
 when 'ler' then campos:='{}';
 when 'vagas' then
   campos:=array['service','date'];
   if dados ? 'professional' then campos:=array_append(campos,'professional'); end if;
 when 'criar' then
   campos:=array['id','service','date','time'];
   if dados ? 'professional' then campos:=array_append(campos,'professional'); end if;
 when 'remarcar' then campos:=array['id','version','date','time'];
 when 'cancelar' then campos:=array['id','version'];
 else raise exception 'Operação inválida' using errcode='23514';
 end case;
 perform wv_interno.validar_agenda(dados,campos);
 if dados->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or dados->>'service' !~ formato or dados->>'professional' !~ formato
 then raise exception 'Dados inválidos' using errcode='23514'; end if;
 if acao='vagas' then
   -- Só expõe horas livres. A gravação revalida o horário em caso de disputa.
   return (
    with turnos as materialized (
      select p.id,wv_interno.turno_atual(unidade,p.id) as t,s.duracao,
             (dados->>'date')::date as dia
      from public.profissionais p join public.servicos s on s.loja_id=p.loja_id
      where p.loja_id=unidade and s.id=(dados->>'service')::uuid
        and (not dados ? 'professional' or p.id=(dados->>'professional')::uuid)
    ), candidatos as (
      select id,dia+make_interval(mins=>m) as inicio,
             duracao+(t->>'prep')::int as total,(t->>'lead')::int as antecedencia
      from turnos cross join lateral generate_series((t->>'start')::int,
        (t->>'end')::int-duracao-(t->>'prep')::int,(t->>'step')::int) as minutos(m)
      where dia between agora::date and agora::date+60
    ), livres as (
      select distinct to_char(c.inicio,'HH24:MI') as hora from candidatos c
      where c.inicio>=agora+make_interval(mins=>c.antecedencia)
      and not exists (select from wv_interno.ocupacoes o
         where o.loja_id=unidade and o.profissional_id=c.id and o.removido_em is null
           and o.periodo && tstzrange(c.inicio::timestamptz,
              c.inicio::timestamptz+make_interval(mins=>c.total),'[)'))
    )
    select jsonb_build_object('times',coalesce(jsonb_agg(hora order by hora),'[]'::jsonb)) from livres
   );
 end if;
 chave:=(dados->>'id')::uuid;
 instante:=(dados->>'date')::date+(dados->>'time')::time;
 if acao<>'ler' then
   -- Serializa reenvios da mesma conta e mantém o vínculo até a gravação.
   perform from public.clientes where id=pessoa and loja_id=unidade and usuario_id=auth.uid() for update;
   if not found then raise insufficient_privilege; end if;
   select * into anterior from public.reservas
    where id=chave and loja_id=unidade and cliente_id=pessoa for update;
 end if;
 if acao='criar' then
   servico:=(dados->>'service')::uuid;
   escolhido:=(dados->>'professional')::uuid;
   if anterior.id is not null then
     if anterior.inicio<>instante or anterior.servico_id<>servico or anterior.status<>'agendado'
        or (escolhido is not null and anterior.profissional_id<>escolhido)
     then raise exception 'Pedido divergente' using errcode='23505'; end if;
   else
     perform from public.servicos where loja_id=unidade and id=servico for share;
     if not found then raise exception 'Serviço indisponível' using errcode='23503'; end if;
     -- Cada tentativa usa os gatilhos de turno e ocupação, inclusive sob concorrência.
     for candidato in select id from public.profissionais where loja_id=unidade
        and (escolhido is null or id=escolhido) order by id loop
       begin
         insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
         values(chave,unidade,candidato,pessoa,servico,instante) returning * into atual;
         exit;
       exception when exclusion_violation then conflito:=true;
                 when check_violation then null;
       end;
     end loop;
     if atual.id is null then
       if conflito then raise exception 'Horário ocupado' using errcode='23P01'; end if;
       if candidato is null then raise exception 'Profissional indisponível' using errcode='23503'; end if;
       raise exception 'Horário fora do turno' using errcode='23514';
     end if;
   end if;
 elsif acao in ('remarcar','cancelar') then
   if anterior.id is null or anterior.versao<>(dados->>'version')::uuid or anterior.status<>'agendado'
   then raise exception 'Reserva indisponível ou alterada' using errcode='40001'; end if;
   perform from public.profissionais where loja_id=unidade and id=anterior.profissional_id for share;
   if anterior.inicio<=agora or anterior.inicio<agora+make_interval(hours=>
      (wv_interno.turno_atual(unidade,anterior.profissional_id)->>'cancel')::int)
   then raise exception 'Prazo para alteração encerrado' using errcode='23514'; end if;
   update public.reservas set inicio=coalesce(instante,anterior.inicio),
     status=case when acao='cancelar' then 'cancelado' else 'agendado' end,
     versao=gen_random_uuid() where id=chave returning * into atual;
 end if;
 if atual.id is not null then
   insert into wv_interno.movimentos(reserva_id,autor,inicio_anterior,inicio_novo,versao)
   values(chave,auth.uid(),anterior.inicio,atual.inicio,atual.versao);
 end if;
 return (select jsonb_build_object('bookings',coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'version',r.versao,'service',r.servico_id,'professional',r.profissional_id,
    'date',to_char(r.inicio,'YYYY-MM-DD'),'time',to_char(r.inicio,'HH24:MI'),
    'min',r.duracao,'prep',r.preparo,'price',r.preco/100.0,'status',r.status
 ) order by r.inicio,r.id),'[]'::jsonb)) from public.reservas r
 where r.loja_id=unidade and r.cliente_id=pessoa);
exception when datetime_field_overflow or invalid_datetime_format then
 raise exception 'Data inválida' using errcode='23514';
 when exclusion_violation then raise exception 'Horário ocupado' using errcode='23P01';
 when unique_violation then raise exception 'Pedido divergente' using errcode='23505';
end $$;
create or replace function public.wv_autoatendimento(acao text,dados jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select wv_interno.autoatendimento(acao,dados)
$$;
revoke all on function public.wv_autoatendimento(text,jsonb),wv_interno.autoatendimento(text,jsonb)
 from public,anon,authenticated;
grant execute on function public.wv_autoatendimento(text,jsonb),wv_interno.autoatendimento(text,jsonb)
 to authenticated;
notify pgrst,'reload schema';
