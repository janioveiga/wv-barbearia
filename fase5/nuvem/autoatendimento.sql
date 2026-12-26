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
 oferta public.servicos%rowtype;
 anterior public.reservas%rowtype;
 atual public.reservas%rowtype;
 conflito boolean:=false;
begin
 case acao
 when 'ler','catalogo' then campos:='{}';
 when 'vagas' then
   if dados ? 'id' then
     campos:=array['id','date'];
     if dados ? 'service' then campos:=array_append(campos,'service'); end if;
   else
     campos:=array['service','date'];
   end if;
   if dados ? 'professional' then campos:=array_append(campos,'professional'); end if;
 when 'criar' then
   campos:=array['id','service','date','time','expectedCents','expectedMinutes'];
   if dados ? 'professional' then campos:=array_append(campos,'professional'); end if;
 when 'remarcar' then campos:=array['id','version','date','time'];
 when 'cancelar' then campos:=array['id','version'];
 else raise exception 'Operação inválida' using errcode='23514';
 end case;
 perform wv_interno.validar_agenda(dados,campos);
 if dados->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or dados->>'service' !~ formato or dados->>'professional' !~ formato
 then raise exception 'Dados inválidos' using errcode='23514'; end if;
 if acao='catalogo' then
   return (select jsonb_build_object(
     'name',l.nome,'open',l.aberta,'today',to_char(agora,'YYYY-MM-DD'),'now',to_char(agora,'HH24:MI:SS'),
     'services',(select coalesce(jsonb_agg(jsonb_build_object(
       'id',s.id,'name',s.nome,'min',s.duracao,'price',s.preco/100.0
     ) order by s.nome,s.id),'[]'::jsonb) from public.servicos s where s.loja_id=unidade),
     'professionals',(select coalesce(jsonb_agg(jsonb_build_object(
       'id',p.id,'name',p.nome,'cancel',wv_interno.turno_atual(unidade,p.id)->'cancel'
     ) || case when p.usuario_id is null then '{"active":false}'::jsonb else '{}'::jsonb end
     order by p.nome,p.id),'[]'::jsonb) from public.profissionais p where p.loja_id=unidade
       and (p.usuario_id is not null or exists(select from public.reservas r
        where r.loja_id=unidade and r.cliente_id=pessoa and r.profissional_id=p.id)))
   ) from public.lojas l where l.id=unidade);
 end if;
 chave:=(dados->>'id')::uuid;
 servico:=(dados->>'service')::uuid;
 escolhido:=(dados->>'professional')::uuid;
 instante:=(dados->>'date')::date+(dados->>'time')::time;
 if acao='vagas' and chave is not null then
   select * into anterior from public.reservas where id=chave and loja_id=unidade and cliente_id=pessoa;
 elsif acao in ('criar','remarcar','cancelar') then
   -- Serializa reenvios da mesma conta e mantém o vínculo até a gravação.
   perform from public.clientes where id=pessoa and loja_id=unidade and usuario_id=auth.uid() for update;
   if not found then raise insufficient_privilege; end if;
   select * into anterior from public.reservas
    where id=chave and loja_id=unidade and cliente_id=pessoa for update;
 end if;
 if acao in ('remarcar','cancelar') or (acao='vagas' and chave is not null) then
   if anterior.id is null or anterior.status<>'agendado'
      or (acao<>'vagas' and anterior.versao<>(dados->>'version')::uuid)
   then raise exception 'Reserva indisponível ou alterada' using errcode='40001'; end if;
   if servico<>anterior.servico_id or escolhido<>anterior.profissional_id
   then raise exception 'Serviço ou profissional divergente' using errcode='23514'; end if;
   servico:=anterior.servico_id;
   escolhido:=anterior.profissional_id;
   if acao<>'vagas' then
     perform from public.profissionais where loja_id=unidade and id=escolhido
      and (acao='cancelar' or usuario_id is not null) for share;
     if not found then raise exception 'Profissional indisponível' using errcode='23514'; end if;
   end if;
   if anterior.inicio<=agora or anterior.inicio<agora+make_interval(hours=>
      (wv_interno.turno_atual(unidade,escolhido)->>'cancel')::int)
   then raise exception 'Prazo para alteração encerrado' using errcode='23514'; end if;
 end if;
 if acao='vagas' then
   -- Só expõe horas livres. A gravação revalida o horário em caso de disputa.
   return (
    with turnos as materialized (
      select p.id,wv_interno.turno_dia(unidade,p.id,(dados->>'date')::date) as t,coalesce(anterior.duracao,s.duracao) as duracao,
             (dados->>'date')::date as dia
      from public.profissionais p join public.servicos s on s.loja_id=p.loja_id
      where p.loja_id=unidade and p.usuario_id is not null and s.id=servico
        and (escolhido is null or p.id=escolhido)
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
           and (o.pausa or o.id is distinct from anterior.id)
           and o.periodo && tstzrange(c.inicio::timestamptz,
              c.inicio::timestamptz+make_interval(mins=>c.total),'[)'))
    )
    select jsonb_build_object('times',coalesce(jsonb_agg(hora order by hora),'[]'::jsonb)) from livres
   );
 end if;
 if acao='criar' then
   if anterior.id is not null then
     if dados->'expectedCents' is distinct from to_jsonb(anterior.preco)
        or dados->'expectedMinutes' is distinct from to_jsonb(anterior.duracao)
        or anterior.inicio<>instante or anterior.servico_id<>servico or anterior.status<>'agendado'
        or (escolhido is not null and anterior.profissional_id<>escolhido)
     then raise exception 'Pedido divergente' using errcode='23505'; end if;
   else
     select * into oferta from public.servicos where loja_id=unidade and id=servico for share;
     if not found then raise exception 'Serviço indisponível' using errcode='23503'; end if;
     -- O cliente confirma o valor exibido. Só o catálogo define o preço gravado.
     if dados->'expectedCents' is distinct from to_jsonb(oferta.preco)
        or dados->'expectedMinutes' is distinct from to_jsonb(oferta.duracao)
     then raise exception 'Serviço alterado' using errcode='40001'; end if;
     -- Cada tentativa usa os gatilhos de turno e ocupação, inclusive sob concorrência.
     for candidato in select id from public.profissionais where loja_id=unidade
        and usuario_id is not null and (escolhido is null or id=escolhido) order by id for share loop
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
