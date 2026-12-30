#!/usr/bin/env bash
# Exporta os esquemas da aplicação diretamente para GPG. A chave privada fica fora do executor.
set -euo pipefail
umask 077
falhar(){ echo "$1" >&2; exit 1; }
[[ $# -eq 1 && -n "$1" && ! -e "$1" ]] || falhar 'Informe uma nova pasta de saída.'
saida=$1
[[ -n "${PGPASSWORD:-}" && -n "${WV_CHAVE_PUBLICA:-}" && -n "${WV_CERTIFICADO:-}" ]] ||
  falhar 'Falta configurar a senha, a chave pública ou o certificado.'
if [[ "${PGHOST:-}" =~ ^db\.[a-z]{20}\.supabase\.co$ ]]; then
  [[ "${PGUSER:-}" == postgres ]] || falhar 'Usuário incorreto para a conexão direta.'
elif [[ "${PGHOST:-}" =~ ^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$ ]]; then
  [[ "${PGUSER:-}" =~ ^postgres\.[a-z]{20}$ ]] || falhar 'Usuário incorreto para o pool de sessão.'
else
  falhar 'Endereço Supabase inválido.'
fi
[[ "$WV_CERTIFICADO" == '-----BEGIN CERTIFICATE-----'*'-----END CERTIFICATE-----'* ]] ||
  falhar 'O certificado deve estar em formato PEM.'
[[ "$WV_CHAVE_PUBLICA" == '-----BEGIN PGP PUBLIC KEY BLOCK-----'* && "${WV_IMPRESSAO:-}" =~ ^[A-F0-9]{40}$ ]] ||
  falhar 'Use uma chave pública GPG e sua impressão digital completa.'
tmp=$(mktemp -d)
export GNUPGHOME="$tmp/gpg"
mkdir "$GNUPGHOME"
limpar(){
  gpgconf --kill gpg-agent || true
  rm -rf "$tmp"
  if [[ -n "${parcial:-}" ]]; then rm -f "$parcial"; fi
}
trap limpar EXIT
# Não herdar um endereço IP, arquivo de serviço ou opções do computador local.
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
export PGDATABASE=postgres PGPORT=5432 PGCONNECT_TIMEOUT=15
export PGSSLMODE=verify-full PGSSLROOTCERT="$tmp/raiz.pem"
printf '%s\n' "$WV_CERTIFICADO" > "$PGSSLROOTCERT"
printf '%s\n' "$WV_CHAVE_PUBLICA" > "$tmp/publica.asc"
unset WV_CERTIFICADO WV_CHAVE_PUBLICA
info=$(gpg --batch --quiet --with-colons --show-keys "$tmp/publica.asc")
id=$(awk -F: '$1=="pub" {principal=1} $1=="fpr" && principal {print $10;principal=0}' <<< "$info")
[[ "$id" == "$WV_IMPRESSAO" ]] || falhar 'A chave de destino não confere.'
gpg --quiet --batch --import "$tmp/publica.asc"
mkdir -m 700 -- "$saida"
parcial="$saida/.copia-incompleta"
# Verificar os primeiros bytes antes de aceitar o fluxo. Não gravar o banco em claro.
validar_formato(){
  env -u PGPASSWORD python3 -I -c '
import shutil, sys
entrada = sys.stdin.buffer
inicio = entrada.read(512)
if len(inicio) != 512 or not inicio.startswith(b"PGDMP"):
    sys.exit(1)
sys.stdout.buffer.write(inicio)
shutil.copyfileobj(entrada, sys.stdout.buffer)
'
}
if ! pg_dump --no-password --format=custom --compress=6 --lock-wait-timeout=30s \
    --schema=public --schema=wv_interno --strict-names 2>"$tmp/pg.log" | validar_formato |
    env -u PGPASSWORD gpg --batch --quiet --trust-model always --compress-algo none --cipher-algo AES256 \
      --encrypt --recipient "$id" --output "$parcial"; then
  falhar 'A exportação ou a criptografia falhou. Confira acesso, certificado, versão do PostgreSQL, permissões e chave.'
fi
[[ -s "$parcial" && $(stat -c %s "$parcial") -le 33554432 ]] ||
  falhar 'Arquivo vazio ou acima de 32 MiB. Verifique a retenção e o orçamento antes de ampliar.'
mv -- "$parcial" "$saida/wv.dump.gpg"
(cd "$saida"; sha256sum wv.dump.gpg > SHA256SUMS)
echo 'Cópia protegida preparada.'
