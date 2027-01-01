#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
db=$(docker run --network none --pull=never --tmpfs /var/lib/postgresql/data:rw,size=200m -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)
trap 'docker rm -fv "$db" >/dev/null' EXIT
for i in {1..100};do if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break;fi;sleep .3;done
sql(){ docker exec -i "$db" psql -XqAt -U postgres -v ON_ERROR_STOP=1; }
{ echo 'create role service_role;create role anon;create role authenticated;';cat ../../fase4/perfis-teste.sql; }|sql
instalar(){ python3 unidade.py <exemplo-unidade.json | sql; }
if retorno=$(instalar 2>&1);then exit 1;fi
grep VEGA_CONTA_NAO_CONFIRMADA <<< "$retorno"
test "$(echo "select to_regclass('public.lojas') is null;"|sql)" = t
echo "insert into auth.users(id,email_confirmed_at) values('00000000-0000-4000-8000-000000000001',now());" | sql
instalar
if retorno=$(instalar 2>&1);then exit 1;fi
grep VEGA_BASE_EXISTENTE <<< "$retorno"
test "$(echo 'select count(*),sum(preco) from public.servicos;'|sql)" = '2|7490'
test "$(echo "select (select count(*) from public.lojas where not aberta),(select count(*) from public.profissionais where dono),(select count(*) from public.clientes),has_function_privilege('anon','public.wv_vagas_publicas(text,jsonb)','execute');"|sql)" = '1|1|0|f'
echo OK
