#!/usr/bin/env bash
# Gera SQL em stdout. Não usa rede nem aplica as migrações.
set -euo pipefail
cd "$(dirname "$0")"
echo 'begin;'
for arquivo in ../../fase4/supabase/migrations/{001_wv,002_meta,003_agenda,004_pausas,005_turnos}.sql piloto.sql mfa.sql escala.sql desempenho.sql cadastros.sql financeiro.sql agenda.sql auditoria.sql; do
 cat "$arquivo"
 echo
done
echo 'commit;'
