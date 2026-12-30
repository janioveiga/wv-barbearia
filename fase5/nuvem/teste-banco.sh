#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
db="wv-piloto-$$"
docker run --pull=never --network none --name "$db" -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine >/dev/null
trap 'docker rm -fv "$db" >/dev/null' EXIT
for i in {1..100}; do
 if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break;fi
 sleep .3
done
{
 echo 'create role anon; create role authenticated;'
 cat ../../fase4/perfis-teste.sql
 bash preparar.sh
 cat teste-auditoria.sql
 cat teste-mfa.sql
 cat teste-recorrencia.sql
 cat historico-feedback.sql feedback.sql teste-historico-feedback.sql teste-feedback.sql
 if [[ "${WV_TESTE_ESCALA:-}" == sim ]]; then cat teste-escala-feedback.sql; fi
 cat autoatendimento.sql teste-autoatendimento.sql
 cat vagas-publicas.sql teste-vagas-publicas.sql
 cat vinculo.sql teste-vinculo.sql
 cat primeiro-cliente.sql teste-primeiro-cliente.sql
 cat profissionais.sql teste-profissionais.sql
 cat contatos.sql teste-contatos.sql
 cat privacidade.sql teste-privacidade.sql
 cat descarte.sql teste-descarte.sql
 cat teste-historico-turno.sql
 echo "select 'autoatendimento OK' as resultado;"
 cat conferir-turno.sql
 cat teste.sql
 cat teste-cadastros.sql teste-financeiro.sql teste-agenda.sql
 echo "insert into auth.users(id,email_confirmed_at) values ('10000000-0000-4000-8000-000000000001',now());"
 sed "s/conta uuid := null/conta uuid := '10000000-0000-4000-8000-000000000001'/" vincular-dono.sql
 echo "select count(*) as donos_de_teste from public.profissionais where dono;"
} | docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres
