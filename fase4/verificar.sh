#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
dir=$(mktemp -d)
export GNUPGHOME="$dir/gpg"
mkdir "$GNUPGHOME"
origem="wv-base-$$"
destino="wv-restauro-$$"
limpar() {
  docker rm -fv "$origem" "$destino" >/dev/null 2>&1 || true
  gpgconf --kill gpg-agent || true
  rm -rf "$dir"
}
trap limpar EXIT
sql() {
 local nome=$1
 shift
 docker exec -i "$nome" psql -Xq -v ON_ERROR_STOP=1 -U postgres "$@"
}
for nome in "$origem" "$destino"; do
 docker run --pull=never --network none -d --name "$nome" -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine >/dev/null
 for i in {1..60}; do
  if docker exec "$nome" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep .3
 done
 sql "$nome" -c 'create role anon; create role authenticated;'
done
sql "$origem" < perfis-teste.sql
sql "$origem" -1 < supabase/migrations/001_wv.sql
sql "$origem" -1 < supabase/migrations/002_meta.sql
sql "$origem" -1 < supabase/migrations/003_agenda.sql
sql "$origem" -1 < supabase/migrations/004_pausas.sql
sql "$origem" < test.sql
# Incluir um registro da nova função e a respectiva trilha no arquivo de teste.
sql "$origem" <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select wv_interno.agendar('00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',true,
  '{"id":"00000000-0000-0000-0000-000000000099","client":"00000000-0000-0000-0000-000000000004",
    "date":"2026-01-07","time":"09:00","status":"agendado","paid":false}');
select wv_interno.pausas('00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000003','bloquear',
  jsonb_build_object('id','00000000-0000-0000-0000-000000000098',
    'date',(now() at time zone 'America/Sao_Paulo')::date+1,'start',955,'end',974));
commit;
SQL
sql "$origem" -v pausa=3 < concorrencia.sql > "$dir/a" &
pid=$!
for i in {1..40}; do
 if grep -q 'Reserva inserida' "$dir/a"; then break; fi
 sleep .05
done
grep -q 'Reserva inserida' "$dir/a"
if sql "$origem" -v pausa=0 < concorrencia.sql 2>"$dir/b"; then exit 1; fi
wait "$pid"
grep '23P01' "$dir/b"
[[ $(sql "$origem" -Atc "select count(*) from reservas where inicio='2026-01-06 10:00-03'") = 1 ]]
for n in 1 5 20; do sql "$origem" -v lojas="$n" < escala.sql; done
sql "$origem" -1 < supabase/migrations/005_turnos.sql
sql "$origem" < teste-turnos.sql
openssl rand -hex 32 > "$dir/chave"
docker exec "$origem" pg_dump -U postgres -Fc postgres |
 gpg --batch --pinentry-mode loopback --passphrase-file "$dir/chave" --symmetric --cipher-algo AES256 -o "$dir/base.gpg"
gpg --batch --pinentry-mode loopback --passphrase-file "$dir/chave" --decrypt "$dir/base.gpg" |
 docker exec -i "$destino" pg_restore --exit-on-error -U postgres -d postgres
for nome in "$origem" "$destino"; do
 sql "$nome" < verificar_copia.sql
 [[ $(sql "$nome" -Atc "select count(*) from reservas r join wv_interno.movimentos m
    on r.id=m.reserva_id and r.versao=m.versao where r.id='00000000-0000-0000-0000-000000000099'
    and m.autor='00000000-0000-0000-0000-000000000002' and m.inicio_novo=r.inicio") = 1 ]]
 echo "Agenda 003 conferida com reserva, autor, horário e versão."
 [[ $(sql "$nome" -Atc "select count(*) from wv_interno.ocupacoes
    where pausa and id='00000000-0000-0000-0000-000000000098' and removido_em is null
    and criado_por='00000000-0000-0000-0000-000000000002'
    and upper(periodo)-lower(periodo)=interval '19 minutes'") = 1 ]]
 echo "Pausa 004 conferida com autor e duração."
 docker exec "$nome" pg_dump -U postgres --restrict-key=VerificacaoWV postgres > "$dir/$nome"
done
diff "$dir/$origem" "$dir/$destino"
echo "Restauração conferida em outra instância, incluindo dados, estrutura e permissões."
