-- Somente a função autorizada e auditada wv_feedback pode chamar esta leitura.
-- A consulta monta o histórico numa única fotografia do banco. Os códigos
-- só relacionam registros dentro do arquivo e não expõem as chaves do banco.
create or replace function wv_interno.historico_feedback(unidade uuid, cliente uuid, identificado boolean)
returns jsonb language plpgsql stable security invoker
set search_path='' set timezone='America/Sao_Paulo' as $$
begin
 if cliente is not null and not exists(select from public.clientes c where c.loja_id=unidade and c.id=cliente)
 then raise invalid_parameter_value; end if;
 return (
 with reservas as materialized (
  select r.* from public.reservas r where r.loja_id=unidade and (cliente is null or r.cliente_id=cliente)
 ), clientes as (
  select c.*, 'C'||row_number() over(order by c.id) codigo
  from public.clientes c where c.loja_id=unidade and (cliente is null or c.id=cliente)
 ), servicos as (
  select s.*,row_number() over(order by s.id) codigo
  from public.servicos s where s.loja_id=unidade and
   (cliente is null or exists(select from reservas r where r.servico_id=s.id))
 ), equipe as (
  select p.*, 'P'||row_number() over(order by p.id) codigo
  from public.profissionais p where p.loja_id=unidade
 )
 select jsonb_build_object(
  'versao',1,'exportadoEm',statement_timestamp(),'fuso','America/Sao_Paulo','moeda','BRL',
  'origem','Painel WV','escopo',case when cliente is null then 'Barbearia' else 'Cliente' end,
  'incluiIdentificacao',identificado,
  'clientes',coalesce((select jsonb_agg(jsonb_build_object('codigo',c.codigo) ||
   case when identificado then jsonb_build_object('nome',c.nome,'email',c.email,'telefone',c.telefone)
    else '{}'::jsonb end order by c.id) from clientes c),'[]'),
  'servicos',coalesce((select jsonb_agg(jsonb_build_object('codigo',s.codigo,'minutos',s.duracao,
   'preco',s.preco/100.0,'nome',case when identificado then s.nome else 'Serviço '||s.codigo end)
   order by s.id) from servicos s),'[]'),
  'reservas',coalesce((select jsonb_agg(jsonb_build_object(
   'cliente',c.codigo,'profissional',case when identificado then p.nome else p.codigo end,'servico',s.codigo,
   'data',r.inicio::date,'hora',to_char(r.inicio,'HH24:MI'),'minutos',r.duracao,'preparo',r.preparo,
   'valor',r.preco/100.0,'pago',a.reserva_id is not null,'recebidoEm',a.recebido_em::date,
   'estado',case r.status when 'agendado' then 'Agendado' when 'iniciado' then 'Em atendimento'
     when 'concluido' then 'Concluído' when 'falta' then 'Faltou' when 'cancelado' then 'Cancelado' end
   ) order by r.inicio,r.id) from reservas r join clientes c on c.id=r.cliente_id
   join servicos s on s.id=r.servico_id join equipe p on p.id=r.profissional_id
   left join public.recebimentos a on a.reserva_id=r.id),'[]')
 ) || case when cliente is null then jsonb_build_object(
  'despesas',coalesce((select jsonb_agg(jsonb_build_object('data',d.data,'categoria',d.categoria,'valor',d.valor/100.0)
    || case when identificado then jsonb_build_object('descricao',d.descricao) else '{}'::jsonb end
    order by d.data,d.id) from public.despesas d where d.loja_id=unidade),'[]'))
 else '{}'::jsonb end);
end $$;
revoke all on function wv_interno.historico_feedback(uuid,uuid,boolean) from public,anon,authenticated;
