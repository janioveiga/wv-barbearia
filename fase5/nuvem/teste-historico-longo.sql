-- Usar exclusivamente pelo teste-historico-longo.sh, que cria um banco descartável.
begin;
set local timezone='America/Sao_Paulo';
set local statement_timeout='120s';
set local request.jwt.claims='{"aal":"aal2"}';
-- Relógio constante, inclusive quando a execução cruza a meia-noite.
create or replace function wv_interno.agora_loja() returns timestamp language sql stable
 set search_path='' as $$ select timestamp '2026-12-31 07:00' $$;
insert into auth.users(id,email_confirmed_at)
 select md5('conta'||i)::uuid,now() from generate_series(1,3) i;
insert into auth.mfa_factors(user_id,status) select id,'verified' from auth.users;
insert into public.lojas(id,nome) values(md5('wv')::uuid,'WV de teste');
insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 select md5('p'||i)::uuid,md5('wv')::uuid,md5('conta'||i)::uuid,'Profissional '||i,i=1
 from generate_series(1,3) i;
insert into public.servicos(id,loja_id,nome,duracao,preco)
 values(md5('corte')::uuid,md5('wv')::uuid,'Corte',40,4500);
insert into public.clientes(id,loja_id,nome,email,cadastrado_por)
 select md5('c'||i||'-'||j)::uuid,md5('wv')::uuid,'Pessoa '||i||'-'||j,
        i||'.'||j||'@example.org',md5('conta'||i)::uuid
 from generate_series(1,3) i,generate_series(0,479) j;

-- 260 semanas passadas, dez horários por dia de segunda a sábado, com pausa de almoço.
-- A agenda futura vai até o último dia permitido, inclusive. A carga em lote
-- ignora a antecedência apenas durante o preparo. As consultas usam as funções reais.
alter table public.reservas disable trigger reservar;
with dias as (
 select d, row_number() over(order by d)::int-1 as seq
 from generate_series(-1820,60) d
 where extract(isodow from date '2026-12-31'+d)<>7
), horarios as (
 select i,d,seq*10+j as k,
  (date '2026-12-31'+d+time '08:00'+j*interval '50 minutes'
   +case when j>=5 then interval '1 hour' else interval '0' end) at time zone 'America/Sao_Paulo' as t
 from dias,generate_series(1,3) i,generate_series(0,9) j
)
insert into public.reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
 select md5('r'||i||'-'||k)::uuid,md5('wv')::uuid,md5('p'||i)::uuid,
        md5('c'||i||'-'||(k % (case when d < -120 then 400 else 480 end)))::uuid,
        md5('corte')::uuid,t,
        case when d>=0 then 'agendado' when k%17=0 then 'falta' when k%19=0 then 'cancelado' else 'concluido' end,
        4500,40,10,tstzrange(t,t+interval '50 minutes')
 from horarios;
alter table public.reservas enable trigger reservar;
insert into public.recebimentos(reserva_id,recebido_em)
 select id,inicio+interval '40 minutes' from public.reservas
 where status='concluido' and right(id::text,1)<>'0';
analyze public.reservas;
analyze public.recebimentos;
analyze public.clientes;

-- Oráculo independente da paginação, incluindo clientes já vistos antes da janela.
create temp table esperado as
 with antigos as (
  select distinct profissional_id,cliente_id from public.reservas
  where inicio<date '2026-12-31'-120 and status='concluido'
 )
 select r.id,r.profissional_id,r.cliente_id,r.status,p.reserva_id is not null as pago,
        a.cliente_id is not null as retorno
 from public.reservas r left join public.recebimentos p on p.reserva_id=r.id
 left join antigos a using(profissional_id,cliente_id)
 where r.inicio::date between date '2026-12-31'-120 and date '2026-12-31'+60;
create temp table lido(id uuid primary key, profissional_id uuid, cliente_id uuid, status text, pago boolean, retorno boolean);
create temp table tempos(pessoa int,rodada int,pagina int,ms numeric,bytes int);
grant select,insert on lido,tempos to authenticated;
select 'Carga | reservas totais '||count(*)||' | visíveis '||(select count(*) from esperado)
 ||' | profissionais 3 | clientes '||(select count(*) from public.clientes) from public.reservas;

set local role authenticated;
do $$
declare
 i int; n int; pag int; proximo uuid; ultimo uuid; saida jsonb; inicio timestamptz; tempo numeric;
begin
 for n in 1..5 loop
  for i in 1..3 loop
   perform set_config('request.jwt.claim.sub',md5('conta'||i)::uuid::text,true);
   pag:=0;
   proximo:=null;
   loop
    pag:=pag+1;
    if pag>25 then raise exception 'A paginação não terminou'; end if;
    ultimo:=proximo;
    inicio:=clock_timestamp();
    saida:=public.wv_agenda(case when ultimo is null then 'ler' else 'ler_lote' end,case when ultimo is null then '{}'::jsonb else jsonb_build_object('after',ultimo) end);
    tempo:=extract(epoch from clock_timestamp()-inicio)*1000;
    insert into tempos values(i,n,pag,tempo,octet_length(saida::text));
    proximo:=(saida->>'next')::uuid;
    if jsonb_array_length(saida->'bookings') not between 1 and (case when pag=1 then 100 else 500 end)
       or (proximo is not null and (saida->>'lote' is distinct from '500' or jsonb_array_length(saida->'bookings')<>(case when pag=1 then 100 else 500 end) or proximo<=ultimo))
       or exists(select from jsonb_array_elements(saida->'bookings') b where (b->>'id')::uuid<=ultimo)
    then raise exception 'Página inválida para o perfil %',i; end if;
    if n=1 then
     insert into lido
      select (b->>'id')::uuid,md5('p'||i)::uuid,(b->>'client')::uuid,b->>'status',
       (b->>'paid')::boolean,(b->>'priorVisit')::boolean
      from jsonb_array_elements(saida->'bookings') b;
    end if;
    exit when proximo is null;
   end loop;
   if pag<>4 then raise exception 'Esperadas quatro páginas, recebidas %',pag;end if;
  end loop;
 end loop;
end $$;
reset role;
do $$
begin
 if not exists(select from esperado where not retorno) or not exists(select from esperado where retorno)
  or exists(table esperado except table lido) or exists(table lido except table esperado)
 then raise exception 'Divergência em escopo, reservas, recebimentos ou visitas anteriores'; end if;
end $$;
select 'OK | Sem vazamento entre agendas, omissões ou duplicatas. Estados, pagamentos e recorrência conferidos.';
select 'Perfil '||pessoa||' | páginas por leitura '||count(*)/5||' | bytes JSON por leitura '||sum(bytes)/5
 ||' | maior página '||max(bytes)||' bytes | p95 por página '||round(percentile_disc(.95) within group(order by ms),2)||' ms'
 from tempos group by pessoa order by pessoa;
select '15 leituras completas | mediana '||round(percentile_disc(.5) within group(order by total),2)
 ||' ms | máximo '||round(max(total),2)||' ms | somente soma do tempo das chamadas SQL sequenciais'
 from (select sum(ms) total from tempos group by pessoa,rodada) t;
rollback;
