-- Somente em PostgreSQL descartável com autenticação simulada.
begin;
set local timezone='America/Sao_Paulo';
insert into auth.users(id,email_confirmed_at)
 select md5('conta'||i)::uuid,now() from generate_series(1,3) i;
insert into public.lojas(id,nome) values
 (md5('wv1')::uuid,'Loja A'),(md5('wv2')::uuid,'Loja B');
insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
 select md5('p'||i)::uuid,md5('conta'||i)::uuid,md5(case when i=3 then 'wv2' else 'wv1' end)::uuid,
        'Privado profissional '||i,i<>2 from generate_series(1,3) i;
insert into public.clientes(id,loja_id,nome,email,telefone)
 select md5('c'||i)::uuid,md5(case when i=3 then 'wv2' else 'wv1' end)::uuid,
        'Privado cliente '||i,'pessoa'||i||'@example.org','+553899999000'||i from generate_series(1,3) i;
insert into public.servicos(id,loja_id,nome,preco,duracao)
 select md5('s'||i)::uuid,md5(case when i=3 then 'wv2' else 'wv1' end)::uuid,
        'Privado serviço '||i,5000+i,35 from generate_series(1,3) i;
-- A ficha 1 tem uma visita de 200 dias com o primeiro profissional.
-- A ficha 2 tem apenas uma falta anterior à janela.
alter table public.reservas disable trigger reservar;
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
 select md5('wv1')::uuid,md5('p'||p)::uuid,md5('c'||c)::uuid,md5('s1')::uuid,
 t,st,4500,30,0,tstzrange(t,t+interval '30 min')
 from (values (1,1,current_date-200+time '10:00','concluido'),
 (1,2,current_date-180+time '11:00','falta'),
 (1,1,current_date-45+time '10:00','concluido'),
 (1,2,current_date-45+time '11:00','concluido'),
 (2,1,current_date-40+time '12:00','concluido')) d(p,c,t,st);
alter table public.reservas enable trigger reservar;
set local role authenticated;
do $$
declare r jsonb;
begin
 perform set_config('request.jwt.claim.sub',md5('conta1')::uuid::text,true);
 r:=public.wv_agenda('ler')->'bookings';
 if jsonb_array_length(r)<>2 or r#>>'{0,priorVisit}' is distinct from 'true' or r#>>'{1,priorVisit}' is distinct from 'false'
 then raise exception 'Visita anterior ignorada ou falta tratada como visita';end if;
 perform set_config('request.jwt.claim.sub',md5('conta2')::uuid::text,true);
 r:=public.wv_agenda('ler')->'bookings';
 if jsonb_array_length(r)<>1 or r#>>'{0,priorVisit}' is distinct from 'false'
 then raise exception 'Histórico de outro profissional misturado';end if;
 raise notice 'OK | Visita de 200 dias, falta antiga, escopo profissional e janela preservada';
end $$;
rollback;
