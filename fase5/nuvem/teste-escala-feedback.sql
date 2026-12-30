-- Executar só no banco descartável de teste-banco.sh.
-- Simula 12 atendimentos/dia x 26 dias x 12 meses, um profissional por loja.
begin;
set local timezone='America/Sao_Paulo';
set local request.jwt.claims='{"aal":"aal2"}';
do $$
declare
 n integer;
 i integer;
 anterior integer:=0;
 inicio timestamptz;
 tempo numeric;
 soma numeric;
 maior numeric;
 bytes integer;
 saida jsonb;
begin
 foreach n in array array[1,5,20] loop
  -- Apenas para inserir o histórico fictício, anterior ao turno vigente.
  alter table public.reservas disable trigger reservar;
  for i in anterior+1..n loop
   insert into auth.users(id,email_confirmed_at) values(md5('dono-'||i)::uuid,now());
   insert into public.lojas(id,nome) values(md5('loja-'||i)::uuid,'Teste '||i);
   insert into public.profissionais(id,usuario_id,loja_id,nome,dono)
    values(md5('p-'||i)::uuid,md5('dono-'||i)::uuid,md5('loja-'||i)::uuid,'Teste',true);
   insert into public.servicos(id,loja_id,nome,preco,duracao)
    values(md5('s-'||i)::uuid,md5('loja-'||i)::uuid,'Corte',4500,40);
   insert into public.clientes(id,loja_id,nome,email)
    select md5('cliente-'||i||'-'||k)::uuid,md5('loja-'||i)::uuid,'Pessoa '||k,'teste'||k||'@example.org'
    from generate_series(0,311) k;
   insert into public.reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,status,preco,duracao,preparo,periodo)
    select md5('loja-'||i)::uuid,md5('p-'||i)::uuid,md5('cliente-'||i||'-'||(k%312))::uuid,
      md5('s-'||i)::uuid,t,'concluido',4500,40,0,tstzrange(t,t+interval '40 minutes')
    from (select k,current_date-365+(k/312)*30+(k/12)%26+time '08:00'+(k%12)*interval '45 min' as t
    from generate_series(0,3743) k) dados;
  end loop;
  alter table public.reservas enable trigger reservar;
  anterior:=n;
  soma:=0; maior:=0;
  for i in 1..n loop
   perform set_config('request.jwt.claim.sub',md5('dono-'||i)::uuid::text,true);
   inicio:=clock_timestamp();
   saida:=public.wv_feedback('exportar','{"individual":false,"identificado":false}')->'historico';
   bytes:=octet_length(saida::text);
   tempo:=extract(epoch from clock_timestamp()-inicio)*1000;
   soma:=soma+tempo;
   maior:=greatest(maior,tempo);
   if jsonb_array_length(saida->'reservas') is distinct from 3744
    or jsonb_array_length(saida->'clientes') is distinct from 312
    or saida::text like '%@example.org%' then raise exception 'Volume ou privacidade incorretos'; end if;
  end loop;
  raise notice 'CARGA | % lojas | % reservas | % bytes por loja | média % ms | máximo % ms',n,n*3744,bytes,round(soma/n,1),round(maior,1);
 end loop;
end $$;
rollback;
