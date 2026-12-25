-- Somente para o administrador do projeto vazio. Substituir o valor abaixo
-- pelo identificador de uma conta de teste já confirmada no Supabase Auth.
do $$
declare
 conta uuid := null;
 unidade uuid;
begin
 if conta is null or not exists(select 1 from auth.users where id=conta and email_confirmed_at is not null)
 then raise exception 'É necessária uma conta de teste com e-mail confirmado.'; end if;
 lock table public.lojas in share row exclusive mode;
 if exists(select 1 from public.lojas) then raise exception 'O piloto já tem uma unidade.'; end if;
 insert into public.lojas(nome) values('WV Barbearia · Teste') returning id into unidade;
 insert into public.profissionais(loja_id,usuario_id,nome,dono) values(unidade,conta,'Dono de teste',true);
 insert into public.servicos(loja_id,nome,duracao,preco) values(unidade,'Serviço de teste',60,0);
end $$;
