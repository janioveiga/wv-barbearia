-- Exclusivamente via teste-mes.sh em banco descartável, identidade fictícia.
begin;
set local timezone='America/Sao_Paulo';
set local statement_timeout='120s';
set local request.jwt.claims='{"aal":"aal2"}';
-- Avança o relógio da agenda. Recebimentos e trilha de auditoria usam a hora da execução.
create or replace function wv_interno.agora_loja() returns timestamp language sql stable
 set search_path='' as $$ select current_setting('teste.agora')::timestamp $$;
insert into auth.users(id,email_confirmed_at)
 select md5('conta'||i)::uuid,now() from generate_series(1,3) i;
insert into auth.mfa_factors(user_id,status) select id,'verified' from auth.users;
insert into public.lojas(id,nome) values(md5('vega')::uuid,'VEGA de teste');
insert into public.profissionais(id,loja_id,usuario_id,nome,dono)
 select md5('p'||i)::uuid,md5('vega')::uuid,md5('conta'||i)::uuid,'Profissional '||i,i=1
 from generate_series(1,3) i;
insert into public.servicos(id,loja_id,nome,duracao,preco)
 values(md5('corte')::uuid,md5('vega')::uuid,'Corte',40,4500);
insert into public.clientes(id,loja_id,nome,email,cadastrado_por)
 select ('10000000-0000-4000-8000-'||lpad((100*i+j)::text,12,'0'))::uuid,
        md5('vega')::uuid,'Pessoa '||i||'-'||j,i||'.'||j||'@example.org',md5('conta'||i)::uuid
 from generate_series(1,3) i,generate_series(0,79) j;

set local role authenticated;
do $$
declare
 dia date; t time; r jsonb; a jsonb; estado text; k int; lidos int;
begin
 for i in 1..3 loop
  perform set_config('request.jwt.claim.sub',md5('conta'||i)::uuid::text,true);
  k:=0;
  for d in 1..30 loop
   dia:=current_date-30+d;
   if d%7=0 then continue; end if;
   for j in 0..11 loop
    k:=k+1;
    t:=time '09:00'+j*interval '50 minutes';
    perform set_config('teste.agora',(dia+t-interval '5 minutes')::text,true);
    -- Chaves decrescentes mantêm o registro novo na primeira página.
    r:=jsonb_build_object('id','20000000-0000-4000-8000-'||lpad((1000*i-k)::text,12,'0'),
      'client','10000000-0000-4000-8000-'||lpad((100*i+k%80)::text,12,'0'),
      'service',md5('corte')::uuid,'date',dia,'time',to_char(t,'HH24:MI'),'status','agendado','paid',false);
    a:=public.wv_agenda('criar',r);
    if j=0 then
     if public.wv_agenda('criar',r) is distinct from a then raise exception 'Reenvio divergente'; end if;
     begin
      perform public.wv_agenda('criar',r||jsonb_build_object('id',gen_random_uuid()));
      raise exception 'Aceitou sobreposição';
     exception when exclusion_violation then null; end;
    end if;
    perform set_config('teste.agora',(dia+t+interval '40 minutes')::text,true);
    estado:=case when k%26=0 then 'cancelado' when k%15=0 then 'falta' else 'concluido' end;
    r:=r||jsonb_build_object('version',a#>>'{bookings,-1,version}','status',estado,'paid',estado='concluido');
    a:=public.wv_agenda('alterar',r);
    if a#>>'{bookings,-1,status}' is distinct from estado then raise exception 'Estado divergente'; end if;
   end loop;
   a:=public.wv_agenda('ler','{}');
   lidos:=jsonb_array_length(a->'bookings');
   if a ? 'next' then
    a:=public.wv_agenda('ler_lote',jsonb_build_object('after',a->>'next'));
    lidos:=lidos+jsonb_array_length(a->'bookings');
   end if;
   if lidos<>k then raise exception 'Fechamento divergente em %',dia; end if;
  end loop;
 end loop;
 perform set_config('request.jwt.claim.sub',md5('conta1')::uuid::text,true);
 for d in 1..30 loop
  perform public.wv_estado('despesas',jsonb_build_object('id',gen_random_uuid(),
    'item','Consumo diário','category','Produtos','amount',320,'date',current_date-30+d));
 end loop;
end $$;
reset role;
do $$
declare b record; desp bigint;
begin
 for i in 1..3 loop
  select count(*) as total,count(distinct inicio::date) as dias,
   count(*) filter(where status='falta') as faltas,count(*) filter(where status='cancelado') as canceladas,
   count(*) filter(where status='concluido') as atendidas,count(p.reserva_id) as pagamentos,
   sum(preco) filter(where p.reserva_id is not null) as receita into b
  from public.reservas r left join public.recebimentos p on p.reserva_id=r.id
  where profissional_id=md5('p'||i)::uuid;
  if row(b.total,b.dias,b.faltas,b.canceladas,b.atendidas,b.pagamentos,b.receita)
   is distinct from row(312,26,20,12,280,280,1260000) then raise exception 'Divergência %',b; end if;
  raise notice 'Profissional % | reservas %, faltas %, canceladas %, concluídas %, recebido R$ %',i,b.total,b.faltas,b.canceladas,b.atendidas,b.receita/100;
 end loop;
 select sum(valor) into desp from public.despesas;
 if desp is distinct from 960000 then raise exception 'Despesas divergentes'; end if;
 raise notice '30 dias | 3 profissionais | despesas R$ % | resultado R$ %',desp/100,(3*b.receita-desp)/100;
end $$;
rollback;
