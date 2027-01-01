#!/usr/bin/env bash
# Teste destrutivo somente em PostgreSQL temporário sem rede. Não lê .env.
set -euo pipefail
cd "$(dirname "$0")"
db=$(docker run --pull=never --network none --tmpfs /var/lib/postgresql/data:rw,size=512m -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)
trap 'docker rm -fv "$db" >/dev/null' EXIT
for i in {1..100}; do
 if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
 sleep .3
done
{
 echo 'create role anon; create role authenticated; create role service_role;'
 cat ../../fase4/perfis-teste.sql
 bash preparar.sh
 cat autoatendimento.sql vinculo.sql primeiro-cliente.sql profissionais.sql historico-feedback.sql feedback.sql vagas-publicas.sql contatos.sql privacidade.sql descarte.sql
 cat ../whatsapp/banco.sql ../whatsapp/vinculo.sql ../whatsapp/avisos.sql
 cat teste-historico-longo.sql
} | docker exec -i "$db" psql -XqAt -v ON_ERROR_STOP=1 -U postgres
