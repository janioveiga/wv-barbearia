-- Exclusivo para banco temporário com autenticação simulada.
begin;
insert into auth.users(id,email_confirmed_at) values ('85000000-0000-4000-8000-000000000001',now());
insert into public.lojas(id,nome) values ('85000000-0000-4000-8000-000000000002','Teste');
insert into public.profissionais(id,loja_id,usuario_id,nome,dono) values
 ('85000000-0000-4000-8000-000000000003','85000000-0000-4000-8000-000000000002',
  '85000000-0000-4000-8000-000000000001','Teste',true);
set local role authenticated;
set local request.jwt.claim.sub='85000000-0000-4000-8000-000000000001';
do $$
begin
 perform public.wv_estado('loja','{"open":true}');
 perform public.wv_estado('loja','{"open":true}');
 perform public.wv_estado('meta','{"goal":5500}');
 perform public.wv_estado('despesas',jsonb_build_object('id','85000000-0000-4000-8000-000000000004',
   'category','Produtos','item','Sigiloso','amount',120.01,'date',(now() at time zone 'America/Sao_Paulo')::date));
 begin
   perform public.wv_estado('loja','{"open":false}');
   raise exception 'Desfazer gravação de teste' using errcode='P0085';
 exception when sqlstate 'P0085' then null;
 end;
end $$;
reset role;
do $$
declare
 loja constant uuid:='85000000-0000-4000-8000-000000000002';
 profissional constant uuid:='85000000-0000-4000-8000-000000000003';
 conta constant uuid:='85000000-0000-4000-8000-000000000001';
 pessoa uuid;
 servico uuid;
 reserva uuid;
 pausa_id uuid:=gen_random_uuid();
 papel text;
begin
 foreach papel in array array['anon','authenticated'] loop
  if has_any_column_privilege(papel,'wv_interno.auditoria','SELECT,INSERT,UPDATE,REFERENCES')
     or has_table_privilege(papel,'wv_interno.auditoria','DELETE,TRUNCATE,TRIGGER')
     or has_function_privilege(papel,'wv_interno.auditar_mudanca()','EXECUTE')
  then raise exception 'Acesso indevido à auditoria'; end if;
 end loop;
 insert into public.clientes(loja_id,nome,email) values(loja,'Sigiloso','sigiloso@example.invalid') returning id into pessoa;
 update public.clientes set telefone='+5534999999999' where id=pessoa;
 insert into public.servicos(loja_id,nome,preco,duracao) values(loja,'Sigiloso',8000,30) returning id into servico;
 insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio)
 values(loja,profissional,pessoa,servico,(wv_interno.agora_loja()::date+2+time '10:00') at time zone 'America/Sao_Paulo') returning id into reserva;
 update public.reservas set status='concluido' where id=reserva;
 insert into public.recebimentos(reserva_id) values(reserva);
 delete from public.recebimentos where reserva_id=reserva;
 insert into wv_interno.turnos(loja_id,profissional_id,dados,alterado_por)
 values(loja,profissional,'{"start":540,"end":960}',conta);
 insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
 values(true,pausa_id,loja,profissional,tstzrange(now()+interval '1 day',now()+interval '25 hours'));
 update wv_interno.ocupacoes set removido_em=now(),removido_por=conta where id=pausa_id and pausa;

 if (select count(distinct origem) from wv_interno.auditoria where loja_id=loja)<>10
    or (select count(*) from wv_interno.auditoria where loja_id=loja)<>15
    or exists(select from wv_interno.auditoria a where loja_id=loja and a::text ~* 'sigiloso|5534999999999')
 then raise exception 'Cobertura incompleta, duplicidade ou exposição de valores'; end if;
 if not exists(select from wv_interno.auditoria where loja_id=loja and origem='lojas' and autor=conta
     and acao='UPDATE' and campos=array['aberta'])
    or not exists(select from wv_interno.auditoria where loja_id=loja and origem='clientes' and registro=pessoa
     and acao='UPDATE' and campos=array['telefone'])
    or not exists(select from wv_interno.auditoria where loja_id=loja and origem='recebimentos' and registro=reserva
     and autor=conta and acao='DELETE')
    or not exists(select from wv_interno.auditoria where loja_id=loja and origem='metas' and mes is not null)
 then raise exception 'Autoria, escopo, chave ou campos incorretos'; end if;
end $$;
rollback;
select 'Auditoria de 10 tabelas, autoria, privacidade, permissões e reversão OK' as resultado;
