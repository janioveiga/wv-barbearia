-- Carga sintética de um mês com 1 profissional e 12 reservas por dia por unidade.
\set ON_ERROR_STOP on
begin;
create temp table amostra as select gen_random_uuid() loja, gen_random_uuid() profissional,
gen_random_uuid() cliente, gen_random_uuid() servico from generate_series(1,:lojas);
insert into public.lojas(id,nome,aberta) select loja,'WV teste',true from amostra;
insert into public.profissionais(id,loja_id,usuario_id,nome,dono) select profissional,loja,gen_random_uuid(),'Dono',true from amostra;
insert into public.clientes(id,loja_id,nome,email) select cliente,loja,'Exemplo','teste@example.org' from amostra;
insert into public.servicos(id,loja_id,nome,preco,duracao,preparo) select servico,loja,'Corte',4500,35,5 from amostra;
\timing on
insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
select loja,profissional,cliente,servico,timestamptz '2027-02-01 09:00-03' + d*interval '1 day'+h*interval '40 minutes'
from amostra cross join generate_series(0,25) d cross join generate_series(0,11) h;
select count(*) reservas, count(distinct loja_id) lojas from public.reservas join amostra on loja_id=loja;
\timing off
rollback;
