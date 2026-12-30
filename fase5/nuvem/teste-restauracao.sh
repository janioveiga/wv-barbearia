#!/usr/bin/env bash
# Somente dados fictícios. O banco e a chave descartáveis são apagados ao sair.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
dir=$(mktemp -d)
export GNUPGHOME="$dir/gpg"
mkdir "$GNUPGHOME"
db=''
limpar(){
  if [[ -n "$db" ]]; then docker rm -fv "$db" >/dev/null || true; fi
  gpgconf --kill gpg-agent || true
  rm -rf "$dir"
}
trap limpar EXIT
db=$(docker run --pull=never --network none -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)
for i in {1..100}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep .3
done
sql(){ docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
{
  echo 'create role anon; create role authenticated; create database recuperado;'
  cat ../../fase4/perfis-teste.sql
  bash preparar.sh
  cat autoatendimento.sql vinculo.sql primeiro-cliente.sql profissionais.sql historico-feedback.sql feedback.sql
  # Mantém a massa fictícia do teste de agenda apenas neste contêiner.
  sed 's/^rollback;$/commit;/' teste-agenda.sql
  cat <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"aal":"aal2"}';
select public.wv_feedback('salvar','{"revisao":0,"feedbacks":["Conferir caixa"]}');
commit;
SQL
  echo "insert into despesas(loja_id,categoria,descricao,valor,data)
    values('10000000-0000-4000-8000-000000000004','Produtos','Teste',1590,current_date);"
} | sql postgres
openssl rand -hex 32 > "$dir/chave"
proteger=(gpg --batch --pinentry-mode loopback --passphrase-file "$dir/chave")
docker exec "$db" pg_dump -U postgres -Fc postgres |
  "${proteger[@]}" --symmetric --cipher-algo AES256 -o "$dir/copia.gpg"
"${proteger[@]}" --decrypt "$dir/copia.gpg" |
  docker exec -i "$db" pg_restore --exit-on-error -U postgres -d recuperado
for base in postgres recuperado; do
  docker exec "$db" pg_dump -U postgres --restrict-key=VerificacaoWV "$base" | sha256sum > "$dir/$base"
  sql "$base" <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
do $$
declare
  loja constant uuid:='10000000-0000-4000-8000-000000000004';
  membro constant uuid:='10000000-0000-4000-8000-000000000002';
begin
  if jsonb_array_length(public.wv_agenda('ler','{}')->'bookings') is distinct from 100
     or jsonb_array_length(public.wv_historico_turno(loja,membro))<1
     or has_table_privilege('authenticated','wv_interno.historico_turnos','SELECT')
  then raise exception 'Agenda, histórico ou permissões inconsistentes'; end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  if public.wv_feedback('ler','{}') is distinct from '{"revisao":1,"feedbacks":["Conferir caixa"]}'::jsonb
    or has_table_privilege('authenticated','wv_interno.eventos_feedback','SELECT')
    or has_function_privilege('authenticated','wv_interno.historico_feedback(uuid,uuid,boolean)','EXECUTE')
  then raise exception 'Feedback ou controle de acesso inconsistente'; end if;
  if public.wv_estado('ler','{}')#>>'{expenses,0,item}' is distinct from 'Teste'
  then raise exception 'Despesa ausente'; end if;
end $$;
rollback;
SQL
done
cmp "$dir/postgres" "$dir/recuperado"
echo 'Cópia protegida e restaurada em outro banco do mesmo PostgreSQL. Conteúdo, estrutura, permissões, agenda, despesas, feedback e histórico conferidos.'
