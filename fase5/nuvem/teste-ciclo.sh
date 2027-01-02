#!/usr/bin/env bash
# PostgreSQL 17 descartável. Não usa o banco nem credenciais do ambiente.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
unset PGHOSTADDR PGDATABASE PGOPTIONS PGPASSWORD PGSERVICE PGSERVICEFILE PGDATA PGPORT
pasta=$(mktemp -d)
export PGHOST="$pasta" PGUSER=postgres GNUPGHOME="$pasta/gpg"
mkdir "$GNUPGHOME"
limpar(){
 if [[ -f "$pasta/pg/postmaster.pid" ]]; then pg_ctl -D "$pasta/pg" -m fast stop >/dev/null || return 1; fi
 gpgconf --kill gpg-agent || true
 rm -rf -- "$pasta"
}
trap limpar EXIT
[[ "$pasta" =~ ^/[a-zA-Z0-9./_-]+$ && ${#pasta} -lt 80 ]]
initdb -D "$pasta/pg" -U postgres -A trust -E UTF8 --no-locale >/dev/null
pg_ctl -D "$pasta/pg" -o "-k $pasta -h '' -F" -l "$pasta/log" start
sql(){ psql -XqAt -v ON_ERROR_STOP=1 -d "$1"; }
echo "create role anon;create role authenticated;create role service_role; create database volta; create database mes;"|sql postgres
for db in postgres volta mes;do
 cat ../../fase4/perfis-teste.sql | sql "$db"
done
python3 instalar.py "$pasta/loja" < exemplo-instalacao.json
echo "insert into auth.users(id,email_confirmed_at) values('00000000-0000-4000-8000-000000000001',now());"|sql postgres
sql postgres <"$pasta/loja/banco.sql"
test "$(echo 'select count(*) from public.servicos'|sql postgres)" = 2
echo 'select loja_id,id,usuario_id,dono from public.profissionais' | sql postgres >"$pasta/equipe"
openssl rand -hex 32 >"$pasta/chave"
gpg_local(){ gpg --batch --pinentry-mode loopback --passphrase-file "$pasta/chave" "$@"; }
pg_dump -Fc --schema=public --schema=wv_interno --strict-names postgres | gpg_local --symmetric --cipher-algo AES256 -o "$pasta/copia.gpg"
gpg_local --decrypt "$pasta/copia.gpg" >"$pasta/copia"
pg_restore -l "$pasta/copia" | grep -v ' SCHEMA - public ' >"$pasta/lista"
echo 'create extension btree_gist; alter table auth.mfa_factors add column factor_type text; alter default privileges in schema public revoke all on tables from authenticated,anon;'|sql volta
pg_restore -e -1 -L "$pasta/lista" -d volta "$pasta/copia"
conferir(){
 {
  echo "set wv.modo_vagas='privado';set wv.total_descartes='0';"
  cat ../backup/lista-equipe.sql ../backup/lista-descarte.sql
  echo "COPY wv_equipe_aprovada FROM STDIN DELIMITER '|';"
  cat "$pasta/equipe"
  echo '\.'
  cat ../backup/conferir-recuperacao.sql
 }|sql volta
}
rejeitar(){
 if conferir >"$pasta/erro" 2>&1;then exit 1;fi
 grep -F "$1" "$pasta/erro"
}
rejeitar WV_CONTAS_AUSENTES
echo "insert into auth.users(id,email_confirmed_at) values('00000000-0000-4000-8000-000000000001',now());"|sql volta
rejeitar WV_FATOR_AUSENTE
echo "insert into auth.mfa_factors select id,'verified','totp' from auth.users;"|sql volta
conferir
{
 bash preparar.sh
 cat autoatendimento.sql vinculo.sql primeiro-cliente.sql profissionais.sql historico-feedback.sql feedback.sql vagas-publicas.sql contatos.sql privacidade.sql descarte.sql
 cat ../whatsapp/banco.sql ../whatsapp/vinculo.sql ../whatsapp/avisos.sql
 cat teste-mes.sql
} | sql mes
