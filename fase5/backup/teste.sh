#!/usr/bin/env bash
# Teste isolado e descartável. Não acessa GitHub, Supabase nem arquivos de configuração.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
tmp=$(mktemp -d)
export GNUPGHOME="$tmp/dono"
mkdir "$GNUPGHOME" "$tmp/bin"
limpar(){
  if [[ -n "${container_teste:-}" ]]; then docker rm -fv "$container_teste" >/dev/null || true; fi
  gpgconf --kill gpg-agent || true
  rm -rf "$tmp"
}
container_teste=''
trap limpar EXIT
gpg --batch --passphrase '' --quick-generate-key 'WV Teste <teste@example.invalid>' rsa3072 encr 1d
export WV_CHAVE_PUBLICA="$(gpg --armor --export teste@example.invalid)"
export WV_IMPRESSAO="$(gpg --with-colons --list-keys teste@example.invalid | awk -F: '$1=="fpr" {print $10}')"
export PGHOST='db.abcdefghijklmnopqrst.supabase.co' PGUSER=postgres PGPASSWORD='apenas-teste'
export WV_CERTIFICADO="-----BEGIN CERTIFICATE-----
ficticio
-----END CERTIFICATE-----"
# Simula somente o transporte. O pg_dump e o pg_restore são reais.
cat >"$tmp/bin/pg_dump" <<'DUMP'
#!/usr/bin/env bash
set -eu
[[ "$PGSSLMODE" == verify-full && -s "$PGSSLROOTCERT" && "$PGPORT" == 5432 ]]
case "${SIMULAR_FALHA:-}" in
  vazio) exit 0 ;;
  truncado) printf 'PGDMP'; exit 0 ;;
  invalido) printf '%1024s' 'formato desconhecido'; exit 0 ;;
esac
if [[ -n "${SIMULAR_FALHA:-}" ]]; then printf 'incompleto'; exit 1; fi
docker exec "$container_teste" pg_dump -U postgres -d postgres "$@"
DUMP
chmod 700 "$tmp/bin/pg_dump"
export PATH="$tmp/bin:$PATH"
for falha in host chave parcial vazio truncado invalido; do
  if (
    case "$falha" in
      host) export PGHOST='alheio.example.invalid' ;;
      chave) export WV_IMPRESSAO='0000000000000000000000000000000000000000' ;;
      parcial|vazio|truncado|invalido) export SIMULAR_FALHA=$falha ;;
    esac
    bash criar.sh "$tmp/$falha"
  ) 2>"$tmp/erro"; then echo "Falha aceita indevidamente ($falha)"; exit 1; fi
  [[ ! -e "$tmp/$falha/wv.dump.gpg" ]]
done
echo "OK | Endereço e chave inválidos rejeitados, falha, saída vazia, curta ou com formato incorreto não publicam arquivo"
export container_teste
container_teste=$(docker run --pull=never --network none --tmpfs /var/lib/postgresql/data:rw,size=384m -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17-alpine)
for i in {1..100}; do
  if docker exec "$container_teste" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep .3
done
sql(){ docker exec -i "$container_teste" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
(
  cd ../nuvem
  echo 'create role anon; create role authenticated; create role service_role; create database restaurado;'
  cat ../../fase4/perfis-teste.sql
  bash preparar.sh
  cat autoatendimento.sql vinculo.sql primeiro-cliente.sql profissionais.sql historico-feedback.sql feedback.sql vagas-publicas.sql contatos.sql privacidade.sql descarte.sql
  cat ../whatsapp/banco.sql ../whatsapp/vinculo.sql ../whatsapp/avisos.sql
  sed 's/^rollback;$/commit;/' teste-agenda.sql
  echo "insert into despesas(loja_id,categoria,descricao,valor,data)
    values('10000000-0000-4000-8000-000000000004','Produtos','Teste',1590,(now() at time zone 'America/Sao_Paulo')::date);"
  cat <<'SQL'
-- Vínculo antigo restaurado não deve readquirir acesso a uma agenda.
insert into wv_interno.numeros_equipe(telefone,loja_id,profissional_id)
 select '5538999990111',loja_id,id from public.profissionais where id='10000000-0000-4000-8000-000000000001';
insert into wv_interno.limites_avisos(loja_id,mensal,teto_centavos,tarifa_centavos)
 values('10000000-0000-4000-8000-000000000004',20,100,5);
-- Manter um atendimento pago e outro em aberto, uma falta e um cancelamento.
with amostra as (
 select id, row_number() over(order by inicio,id) as n
 from public.reservas where inicio<now() order by inicio,id limit 4
)
update public.reservas r set status=case a.n when 3 then 'falta' when 4 then 'cancelado' else 'concluido' end
 from amostra a where r.id=a.id;
insert into public.recebimentos(reserva_id)
 select id from public.reservas where status='concluido' order by inicio,id limit 1;
-- Somente a massa de teste. O terceiro profissional ainda não tinha e-mail confirmado.
update auth.users set email_confirmed_at=now() where email_confirmed_at is null;
insert into auth.users(id,email,email_confirmed_at) values ('10000000-0000-4000-8000-000000000010','teste@example.org',now());
update public.clientes set usuario_id='10000000-0000-4000-8000-000000000010'
 where id='10000000-0000-4000-8000-000000000005';
begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"aal":"aal2"}';
select public.wv_feedback('salvar','{"revisao":0,"feedbacks":["Rever o caixa"]}');
commit;
insert into public.clientes(id,loja_id,nome,email) values
 ('71000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','Antigo','antigo@example.invalid');
SQL
) | sql postgres
bash criar.sh "$tmp/saida"
[[ $(find "$tmp/saida" -type f | wc -l) == 2 ]]
(cd "$tmp/saida"; sha256sum -c SHA256SUMS)
# Reproduzir o empacotamento do artefato sem rede, restaurando apenas a cópia extraída.
python3 - "$tmp" <<'PYZIP'
from pathlib import Path
from zipfile import ZipFile
import sys
base=Path(sys.argv[1])
with ZipFile(base/'artefato.zip','w') as z:
 for nome in ('wv.dump.gpg','SHA256SUMS'):
  z.write(base/'saida'/nome,nome)
with ZipFile(base/'artefato.zip') as z:
 z.extractall(base/'retorno')
PYZIP
(cd "$tmp/retorno"; sha256sum -c SHA256SUMS)
cmp "$tmp/saida/SHA256SUMS" "$tmp/retorno/SHA256SUMS"
# A autenticação do Supabase é uma dependência externa ao arquivo da aplicação.
{ cat ../../fase4/perfis-teste.sql; echo 'create extension btree_gist; alter default privileges in schema public revoke all on tables from anon, authenticated;'; } | sql restaurado
gpg --batch --decrypt "$tmp/retorno/wv.dump.gpg" > "$tmp/base.dump"
docker exec -i "$container_teste" pg_restore --list < "$tmp/base.dump" > "$tmp/itens"
if grep -E ' TABLE DATA (auth|storage) ' "$tmp/itens"; then exit 1; fi
# A instalação limpa já possui public com btree_gist. Preservar os objetos e os grants.
grep -vE ' SCHEMA - public ' "$tmp/itens" | docker exec -i "$container_teste" sh -c 'cat >/tmp/lista'
docker exec -i "$container_teste" pg_restore --exit-on-error --single-transaction -L /tmp/lista -U postgres -d restaurado < "$tmp/base.dump"
for db in postgres restaurado; do
  docker exec "$container_teste" pg_dump --restrict-key=TesteWV -n public -n wv_interno -U postgres "$db" > "$tmp/$db.sql"
done
diff -u "$tmp/postgres.sql" "$tmp/restaurado.sql"
sql restaurado <<'SQL'
do $$
begin
 if (select count(*) from public.reservas where status='concluido')<>2
 or (select count(*) from public.reservas where status='falta')<>1
 or (select count(*) from public.reservas where status='cancelado')<>1
 or (select sum(preco) from public.reservas where status='concluido') is distinct from 9180
 or (select sum(preco) from public.reservas r join public.recebimentos p on p.reserva_id=r.id) is distinct from 4590
 or (select sum(valor) from public.despesas) is distinct from 1590
 then raise exception 'Divergência nos estados, no faturamento ou no caixa restaurado';end if;
end $$;
SQL
echo 'OK | Cópia GPG por chave pública, restauração do piloto e comparação de dados, estrutura e permissões em outro banco local'

echo "alter table auth.mfa_factors add column factor_type text not null default 'totp';" | sql restaurado
# A cópia da aplicação por si só não pode ser tratada como uma recuperação completa.
recusar(){
 if { echo "set wv.modo_vagas='${2:-publico}';"; cat conferir-recuperacao.sql; } | sql restaurado >"$tmp/log" 2>&1; then
  echo 'Validação aceitou uma restauração incompleta.' >&2; exit 1
 fi
 grep -Fq "$1" "$tmp/log" || { cat "$tmp/log";exit 1; }
}
recusar 'WV_CONTAS_AUSENTES'
# Simula um processo separado e autorizado de recuperação das identidades originais.
# Não há cópia de credenciais, sessões nem fatores do serviço de autenticação.
docker exec "$container_teste" pg_dump -U postgres --data-only -t auth.users postgres | sql restaurado
recusar 'WV_FATOR_AUSENTE'
sql restaurado <<'SQL'
insert into auth.mfa_factors(user_id,status) select usuario_id,'verified' from public.profissionais where usuario_id is not null;
update auth.users set email_confirmed_at=null where id='10000000-0000-4000-8000-000000000010';
SQL
recusar 'WV_EMAIL_PENDENTE'
sql restaurado <<'SQL'
update auth.users set email_confirmed_at=now() where email_confirmed_at is null;
grant select on wv_interno.feedback to authenticated;
SQL
recusar 'WV_ACESSO_DIRETO'
echo "update auth.mfa_factors set factor_type='phone'" | sql restaurado
recusar 'WV_FATOR_AUSENTE'
echo "update auth.mfa_factors set factor_type='totp'" | sql restaurado
echo 'revoke select on wv_interno.feedback from authenticated;' | sql restaurado
# Uma restauração não pode liberar colunas, ignorar o isolamento ou perder as permissões do piloto.
echo 'grant select(autor) on wv_interno.eventos_contato to anon;' | sql restaurado
recusar 'WV_ACESSO_DIRETO'
echo 'revoke select(autor) on wv_interno.eventos_contato from anon;' | sql restaurado
echo 'alter table public.reservas disable row level security;' | sql restaurado
recusar 'WV_ISOLAMENTO'
echo 'alter table public.reservas enable row level security;' | sql restaurado
echo 'alter table public.clientes disable trigger auditar_mudanca;' | sql restaurado
recusar 'WV_AUDITORIA'
echo 'alter table public.clientes enable trigger auditar_mudanca;' | sql restaurado
echo 'alter role authenticated bypassrls;' | sql restaurado
recusar 'WV_PAPEL'
echo 'alter role authenticated nobypassrls;' | sql restaurado
echo 'grant execute on function public.wv_agenda(text,jsonb) to anon;' | sql restaurado
recusar 'WV_FUNCAO'
echo 'revoke execute on function public.wv_agenda(text,jsonb) from anon;' | sql restaurado
echo 'revoke execute on function public.wv_solicitar_privacidade(text) from authenticated;' | sql restaurado
recusar 'WV_FUNCAO'
echo 'grant execute on function public.wv_solicitar_privacidade(text) to authenticated;' | sql restaurado
echo 'revoke execute on function public.wv_vagas_publicas(text,jsonb) from anon;' | sql restaurado
recusar 'WV_VAGAS'
recusar 'WV_WHATSAPP_VINCULO' privado
echo 'grant execute on function public.wv_vagas_publicas(text,jsonb) to anon;' | sql restaurado
recusar 'WV_VAGAS' privado
# Sem a lista externa, a conferência final deve falhar mesmo com acessos corretos.
recusar 'WV_WHATSAPP_VINCULO'
echo 'delete from wv_interno.numeros_equipe;' | sql restaurado
echo "insert into wv_interno.desafios_whatsapp(profissional_id,destino,resumo,sal)
 select id,'x','y',gen_random_uuid() from public.profissionais limit 1;" | sql restaurado
recusar 'WV_WHATSAPP_DESAFIO'
echo 'delete from wv_interno.desafios_whatsapp;' | sql restaurado
echo 'insert into wv_interno.aceites_lembretes select id,gen_random_uuid(),now(),now() from public.clientes limit 1;' | sql restaurado
recusar 'WV_WHATSAPP_ACEITE'
echo 'delete from wv_interno.aceites_lembretes;' | sql restaurado
recusar 'WV_WHATSAPP_COTA'
echo 'update wv_interno.limites_avisos set mensal=0;' | sql restaurado
echo 'grant execute on function public.wv_entrega_aviso(uuid,text) to authenticated;' | sql restaurado
recusar 'WV_WHATSAPP_PERMISSAO'
echo 'revoke execute on function public.wv_entrega_aviso(uuid,text) from authenticated;' | sql restaurado
# Uma cópia antiga não pode reabrir convites retirados depois da cópia.
echo "insert into wv_interno.convites select id,loja_id,gen_random_uuid(),'x',now()+interval '1 hour' from public.clientes limit 1" | sql restaurado
recusar 'WV_CONVITE_ATIVO'
echo "update wv_interno.convites set expira_em=now()-interval '1 hour';
 insert into wv_interno.convites_equipe(loja_id,usuario_id,emissor,nome,contato)
 select id,gen_random_uuid(),gen_random_uuid(),'Teste','x' from public.lojas limit 1" | sql restaurado
recusar 'WV_CONVITE_ATIVO'
echo "update wv_interno.convites_equipe set expira_em=now()-interval '1 hour'" | sql restaurado
for fn in wv_avisos wv_lembretes wv_meu_whatsapp;do
 echo "revoke execute on function public.$fn(text,jsonb) from authenticated" | sql restaurado
 recusar 'WV_FUNCAO'
 echo "grant execute on function public.$fn(text,jsonb) to authenticated" | sql restaurado
done
echo 'alter function public.wv_respostas(uuid) rename to retirada_teste' | sql restaurado
recusar 'WV_ROTINA_AUSENTE'
echo 'alter function public.retirada_teste(uuid) rename to wv_respostas' | sql restaurado
recusar 'WV_LISTA_AUSENTE'
echo 'OK | Vínculo antigo, cota ativa e recibos com acesso indevido bloquearam a liberação do banco restaurado'
cat > "$tmp/pedido" <<'SQL'
insert into wv_interno.pedidos_privacidade(loja_id,cliente_id,id,tipo)
 values('10000000-0000-4000-8000-000000000004','71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000002','exclusao');
select wv_interno.descartar_ficha('10000000-0000-4000-8000-000000000004','71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000002');
SQL
sql postgres < "$tmp/pedido"
sql postgres > "$tmp/descartes.csv" <<'SQL'
copy (select c.loja_id,c.id,p.id from public.clientes c join wv_interno.pedidos_privacidade p
 on p.cliente_id=c.id and p.loja_id=c.loja_id where c.descartado_em is not null) to stdout with csv;
SQL
[[ $(wc -l < "$tmp/descartes.csv") -eq 1 ]]
conferir_lista(){
 { cat lista-descarte.sql; echo "set wv.total_descartes='${1:-1}';"; echo 'copy pg_temp.wv_descartes from stdin with csv;'; cat "$tmp/descartes.csv"; echo '\.'; cat conferir-recuperacao.sql; } | sql restaurado
}
if conferir_lista 2 > "$tmp/log" 2>&1; then echo 'Lista truncada'; exit 1; fi
grep -q WV_LISTA_INCOMPLETA "$tmp/log" || { cat "$tmp/log";exit 1; }
if conferir_lista > "$tmp/log" 2>&1; then echo 'Ficha reativada'; exit 1; fi
grep -q WV_DESCARTE_PENDENTE "$tmp/log" || { cat "$tmp/log";exit 1; }
sql restaurado < "$tmp/pedido"
conferir_lista
# A lista é obtida na base de origem, fora do banco restaurado. Somente dados fictícios.
echo 'copy (select loja_id,id,usuario_id,dono from public.profissionais where usuario_id is not null) to stdout with csv' | sql postgres >"$tmp/equipe.csv"
sql restaurado <<'SQL'
revoke execute on function public.wv_vagas_publicas(text,jsonb) from anon;
do $$declare t regclass;begin
 for t in select oid::regclass from pg_class where relnamespace='wv_interno'::regnamespace and relkind='r'
 loop execute format('alter table %s enable row level security',t); end loop;
end $$;
alter table wv_interno.convites_equipe disable row level security;
SQL
recusar 'WV_ISOLAMENTO' privado
echo 'alter table wv_interno.convites_equipe enable row level security;
 create function public.wv_teste() returns int language sql as $$select 1$$;' | sql restaurado
recusar 'WV_ROTINA_PUBLICA' privado
echo 'drop function public.wv_teste()' | sql restaurado
recusar 'WV_EQUIPE_AUSENTE' privado
conferir_privado(){
 { echo "set wv.modo_vagas='privado'; set wv.total_descartes='1';"
   cat lista-equipe.sql lista-descarte.sql
   echo 'copy pg_temp.wv_equipe_aprovada from stdin with csv;'
   cat "$tmp/equipe.csv"; echo '\.'
   echo "$1"
   echo 'copy pg_temp.wv_descartes from stdin with csv;'
   cat "$tmp/descartes.csv";echo '\.'
   cat conferir-recuperacao.sql; } | sql restaurado
}
for divergencia in 'delete from wv_equipe_aprovada where not dono;' 'update wv_equipe_aprovada set dono=not dono;' 'update wv_equipe_aprovada set usuario_id=gen_random_uuid();';do
 if conferir_privado "$divergencia" >"$tmp/log" 2>&1;then echo 'Equipe alterada aceita';exit 1;fi
 grep -q WV_EQUIPE_DIVERGENTE "$tmp/log" || { cat "$tmp/log";exit 1; }
done
conferir_privado ''
echo 'OK | Piloto privado, equipe aprovada, cargos, autenticador, convites e permissões das 29 funções'
echo 'OK | Lista ausente e retorno de ficha descartada bloquearam o aceite até a reconciliação'
echo 'OK | Recusados acesso a coluna, falta de isolamento, poderes elevados, função exposta e permissões perdidas'
sql restaurado <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claims='{"aal":"aal2"}';
do $$
begin
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
 if public.wv_feedback('ler','{}')#>>'{feedbacks,0}' is distinct from 'Rever o caixa'
    or public.wv_estado('ler','{}')#>>'{expenses,0,item}' is distinct from 'Teste'
 then raise exception 'Dono não recuperou orientações ou despesas';end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 if jsonb_array_length(public.wv_agenda('ler','{}')->'bookings') is distinct from 100
 then raise exception 'Agenda inacessível';end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);
 if public.wv_autoatendimento('catalogo')->>'name' is distinct from 'Teste'
 then raise exception 'Ficha sem acesso ao catálogo';end if;
 begin perform public.wv_feedback('ler','{}');raise exception 'Cliente acessou o painel do dono';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
SQL
echo 'OK | Restauração bloqueada no ensaio sem contas, segundo fator ou confirmação e com acesso direto indevido'
echo 'OK | Perfis simulados após recuperar identidades em separado. Caixa, feedback, agenda, catálogo e isolamento verificados'

# Um ensaio independente não pode depender do banco de origem.
docker rm -fv "$container_teste" >/dev/null
container_teste=''
soma=$(sha256sum "$tmp/retorno/wv.dump.gpg"|cut -d' ' -f1)
if bash ensaiar.sh "$tmp/retorno" "$(printf '%064d' 0)" >"$tmp/log" 2>&1;then exit 1;fi
grep -q WV_INTEGRIDADE "$tmp/log"
bash ensaiar.sh "$tmp/retorno" "$soma"
