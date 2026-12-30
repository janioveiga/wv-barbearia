-- Instalar após autoatendimento.sql. Destinado ao piloto de uma única loja.
-- A função expõe apenas o catálogo comercial e os horários livres. Nem mesmo
-- o papel de visitante precisa de USAGE no esquema wv_interno.
begin;
create or replace function public.wv_vagas_publicas(acao text,dados jsonb default '{}')
returns jsonb language plpgsql stable security definer
set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 unidade uuid;
 agora timestamp:=wv_interno.agora_loja();
 dia date;
 servico uuid;
 escolhido uuid;
 campos text[];
 formato constant text:='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
 -- A consulta estável usa uma única fotografia. Não aceitar unidade informada
 -- pelo visitante nem selecionar uma unidade arbitrária se houver várias.
 select l.id into strict unidade from public.lojas l;
 case acao
 when 'catalogo' then
  perform wv_interno.validar_agenda(dados,'{}');
  return (select jsonb_build_object(
   'name',l.nome,'open',l.aberta,'today',to_char(agora,'YYYY-MM-DD'),'now',to_char(agora,'HH24:MI:SS'),
   'services',(select coalesce(jsonb_agg(jsonb_build_object(
     'id',s.id,'name',s.nome,'min',s.duracao,'price',s.preco/100.0
    ) order by s.nome,s.id),'[]'::jsonb) from public.servicos s where s.loja_id=unidade),
   'professionals',(select coalesce(jsonb_agg(jsonb_build_object(
     'id',p.id,'name',p.nome,'cancel',wv_interno.turno_atual(unidade,p.id)->'cancel'
    ) order by p.nome,p.id),'[]'::jsonb) from public.profissionais p
    where p.loja_id=unidade and p.usuario_id is not null)
   ) from public.lojas l where l.id=unidade);
 when 'vagas' then
  campos:=array['service','date'];
  if dados ? 'professional' then campos:=array_append(campos,'professional'); end if;
  perform wv_interno.validar_agenda(dados,campos);
  if dados->>'service' !~ formato or dados->>'professional' !~ formato
  then raise check_violation using message='Dados inválidos'; end if;
 else raise check_violation using message='Operação indisponível';
 end case;
 dia:=(dados->>'date')::date;
 if dia not between agora::date and agora::date+60 then return '{"times":[]}'::jsonb; end if;
 servico:=(dados->>'service')::uuid;
 escolhido:=(dados->>'professional')::uuid;
 -- As mesmas regras de escala, preparo, antecedência e ocupação do
 -- autoatendimento. Nenhuma reserva pode ser ignorada como numa remarcação.
 return (
  with turnos as materialized (
   select p.id,wv_interno.turno_dia(unidade,p.id,dia) as t,s.duracao
   from public.profissionais p join public.servicos s on s.loja_id=p.loja_id
   where p.loja_id=unidade and p.usuario_id is not null and s.id=servico
     and (escolhido is null or p.id=escolhido)
  ), candidatos as (
   select id,dia+make_interval(mins=>m) as inicio,
          duracao+(t->>'prep')::int as total,(t->>'lead')::int as antecedencia
   from turnos cross join lateral generate_series((t->>'start')::int,
      (t->>'end')::int-duracao-(t->>'prep')::int,(t->>'step')::int) as minutos(m)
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
exception
 when no_data_found or too_many_rows then raise insufficient_privilege using message='Agenda indisponível';
 when datetime_field_overflow or invalid_datetime_format then raise check_violation using message='Data inválida';
end $$;
revoke all on function public.wv_vagas_publicas(text,jsonb) from public,anon,authenticated;
grant execute on function public.wv_vagas_publicas(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
