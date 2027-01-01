#!/usr/bin/env bash
# Verificação técnica isolada. Não faz login, não altera o Supabase e não autoriza reabertura.
set -euo pipefail
umask 077
falhar(){ echo "$1" >&2;exit 1; }
[[ $# -eq 2 && "$2" =~ ^[0-9a-f]{64}$ ]] || falhar 'Informe a pasta da cópia e o SHA-256 conferido por canal independente.'
base=$(cd "$(dirname "$0")" && pwd)
cd -- "$1"
[[ -f wv.dump.gpg && ! -L wv.dump.gpg && -f SHA256SUMS && ! -L SHA256SUMS ]] || falhar 'WV_INTEGRIDADE | Cópia incompleta.'
[[ $(stat -c %s SHA256SUMS) -le 128 && $(stat -c %s wv.dump.gpg) -le 33554432 ]] || falhar 'WV_INTEGRIDADE | Tamanho inesperado.'
[[ $(cat SHA256SUMS) == "$2  wv.dump.gpg" && $(sha256sum wv.dump.gpg) == "$2  wv.dump.gpg" ]] || falhar 'WV_INTEGRIDADE | A cópia não corresponde ao registro.'
unset PGPASSWORD PGHOST PGUSER PGDATABASE PGOPTIONS PGSERVICE PGSERVICEFILE
# Sem diretórios da máquina montados. O banco e a cópia aberta ficam em volumes de memória.
db=$(docker run --pull=never --network none --log-driver none --tmpfs /var/lib/postgresql/data:rw,size=512m \
 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=80m --pids-limit 160 -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)
limpar(){ docker rm -fv "$db" >/dev/null || echo 'Verifique a remoção da instância temporária.' >&2; }
trap limpar EXIT
trap 'exit 1' HUP INT TERM
for i in {1..100};do
 if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null;then break;fi
 sleep .3
done
interno(){ docker exec -i --user postgres "$db" "$@"; }
sql(){ interno psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d postgres; }
# Usar apenas artefato confiável. O GPG valida a integridade antes de o arquivo ser processado.
gpg --quiet --no-auto-key-retrieve --decrypt wv.dump.gpg | interno sh -c 'umask 077;cat >/tmp/base' ||
 falhar 'WV_GPG | Falha ao abrir a cópia. Verifique o arquivo e a chave.'
interno sh -ec '
 pg_restore --list /tmp/base >/tmp/itens
 if grep -Eq " TABLE DATA (auth|storage) " /tmp/itens;then exit 1;fi
 grep -vE " SCHEMA - public " /tmp/itens >/tmp/lista
' 2>/dev/null || falhar 'WV_FORMATO | Arquivo incompatível com a aplicação.'
{
 echo 'create role anon;create role authenticated;create role service_role;create schema extensions;create extension btree_gist with schema extensions;'
 cat "$base/../../fase4/perfis-teste.sql"
 echo "alter table auth.mfa_factors add column factor_type text;
 alter default privileges in schema public revoke all on tables from anon,authenticated;"
} | sql >/dev/null
interno pg_restore --exit-on-error --single-transaction --use-list=/tmp/lista -U postgres -d postgres /tmp/base 2>/dev/null ||
 falhar 'WV_RESTAURACAO | Restauração interrompida. Confira versão, extensões e papéis em ambiente isolado.'
[[ $(sql <"$base/../nuvem/conferir-piloto.sql") == '29|29|' ]] || falhar 'WV_ESTRUTURA | Faltam funções da versão atual.'
sql >/dev/null 2>&1 <<'SQL' || falhar 'WV_CONSISTENCIA | Confira vínculos, pagamentos ou privilégios.'
begin read only;
set local statement_timeout='30s';
do $$
begin
 if not exists(select from public.lojas) or exists(
  select from public.lojas l where (select count(*) from public.profissionais p
   where p.loja_id=l.id and p.dono and p.usuario_id is not null)<>1)
 or exists(select from public.recebimentos p left join public.reservas r on p.reserva_id=r.id
   where r.status is distinct from 'concluido')
 or exists(select from pg_class c where relnamespace in ('public'::regnamespace,'wv_interno'::regnamespace)
   and relkind in ('r','p','m','v','f') and exists(select from unnest(array['anon','authenticated']) papel
    where has_any_column_privilege(papel,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege(papel,c.oid,'DELETE,TRUNCATE,TRIGGER')))
 then raise exception 'Falha na conferência';end if;
end $$;
rollback;
SQL
echo 'OK | Restauração isolada concluída. 29 funções, responsáveis, recebimentos e acesso direto conferidos.'
echo 'Pendente | Conferir identidades, segundo fator, equipe autorizada, descartes e permissões antes de liberar.'
