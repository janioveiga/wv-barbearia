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

-- Importa reservas anteriores à escala atual, preservando o preço na data do corte.
alter table public.reservas disable trigger reservar;
insert into public.reservas(id,loja_id,cliente_id,profissional_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
 select md5('r'||i)::uuid,md5(case when i=3 then 'wv2' else 'wv1' end)::uuid,
        md5('c'||i)::uuid,md5('p'||i)::uuid,md5('s'||i)::uuid,t,
        case when i=1 then 'concluido' else 'falta' end,4000+i,35,0,tstzrange(t,t+interval '35 minutes')
 from (values(1,current_date-200+time '21:30'),(2,current_date-1+time '08:00'),(3,current_date-1+time '09:00')) d(i,t);
alter table public.reservas enable trigger reservar;
insert into public.recebimentos(reserva_id) values(md5('r1')::uuid);
insert into public.despesas(loja_id,categoria,descricao,valor,data)
 select md5('wv'||i)::uuid,'Aluguel','Privado aluguel '||i,20000+i,current_date-200 from generate_series(1,2) i;

do $$
declare
 a uuid:=md5('wv1')::uuid;
 c uuid:=md5('c1')::uuid;
 geral jsonb;
 individual jsonb;
 reserva jsonb;
begin
 if has_function_privilege('authenticated','wv_interno.historico_feedback(uuid,uuid,boolean)','execute')
    or has_function_privilege('anon','wv_interno.historico_feedback(uuid,uuid,boolean)','execute')
 then raise exception 'Histórico interno exposto'; end if;
 geral:=wv_interno.historico_feedback(a,null,false);
 if jsonb_array_length(geral->'clientes') is distinct from 2
    or jsonb_array_length(geral->'servicos') is distinct from 2
    or jsonb_array_length(geral->'reservas') is distinct from 2
    or jsonb_array_length(geral->'despesas') is distinct from 1
    or geral#>'{despesas,0,valor}' is distinct from '200.01'::jsonb
 then raise exception 'Histórico geral incompleto ou misturado'; end if;
 if geral::text ~* '(Privado|@example|553899999|[0-9a-f]{8}-[0-9a-f]{4}-|"email"|"telefone"|"descricao")'
 then raise exception 'Identificação indevida no histórico'; end if;
 if (select count(distinct r->>'profissional') from jsonb_array_elements(geral->'reservas') r)<>2
 then raise exception 'Profissionais perderam a distinção'; end if;
 individual:=wv_interno.historico_feedback(a,c,false);
 if individual ? 'despesas' or individual::text ~* '(Privado|@example|553899999|[0-9a-f]{8}-[0-9a-f]{4}-|"email"|"telefone"|"descricao")'
    or jsonb_array_length(individual->'clientes') is distinct from 1
    or jsonb_array_length(individual->'reservas') is distinct from 1
 then raise exception 'Exportação individual sem identificação incorreta'; end if;
 individual:=wv_interno.historico_feedback(a,c,true);
 if individual ? 'despesas' or jsonb_array_length(individual->'clientes') is distinct from 1
    or jsonb_array_length(individual->'reservas') is distinct from 1
    or jsonb_array_length(individual->'servicos') is distinct from 1
    or individual#>>'{clientes,0,email}' is distinct from 'pessoa1@example.org'
    or individual#>>'{clientes,0,telefone}' is distinct from '+5538999990001'
    or individual::text ~ '(Privado (cliente|serviço|profissional) [23]|pessoa[23]@)'
 then raise exception 'Exportação individual incorreta'; end if;
 reserva:=individual#>'{reservas,0}';
 if reserva->'valor' is distinct from '40.01'::jsonb or reserva->'pago' is distinct from 'true'::jsonb
    or reserva->>'data' is distinct from (current_date-200)::text or reserva->>'hora' is distinct from '21:30'
    or reserva->'cliente' is distinct from individual#>'{clientes,0,codigo}'
    or reserva->'servico' is distinct from individual#>'{servicos,0,codigo}'
 then raise exception 'Reserva histórica fora de escopo, com data ou valor incorretos'; end if;
 begin
  individual:=wv_interno.historico_feedback(a,md5('c3')::uuid,true);
  if individual->'clientes' is distinct from '[]'::jsonb or individual->'reservas' is distinct from '[]'::jsonb
  then raise exception 'Cliente de outra loja no histórico'; end if;
 exception when insufficient_privilege or invalid_parameter_value or no_data_found then null;
 end;
 raise notice 'OK | Histórico de 200 dias, duas agendas, pagamento, despesas, proteção de identidade, cliente e loja';
end $$;
rollback;
