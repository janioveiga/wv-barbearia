#!/usr/bin/env bash
# Gera uma migração para a base da WV com os quatro primeiros pacotes já aplicados.
# O executor deve envolver o conteúdo inteiro em uma transação. Não abre conexão.
set -euo pipefail
cd "$(dirname "$0")"
cat <<'SQL'
set local lock_timeout='5s';
do $$
begin
 if to_regprocedure('public.wv_agenda(text,jsonb)') is null
  or to_regprocedure('public.wv_estado(text,jsonb)') is null
  or to_regprocedure('public.wv_historico_turno(uuid,uuid)') is not null
  or to_regclass('wv_interno.auditoria') is not null
  or (select count(*) from public.lojas)<>1
  or (select count(*) from public.profissionais where dono and usuario_id is not null)<>1
 then raise exception 'Base incompatível com a atualização privada'; end if;
end $$;
SQL
bash completar-privado.sh
