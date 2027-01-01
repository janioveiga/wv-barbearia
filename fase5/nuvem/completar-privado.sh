# Trecho comum para bases novas e atualização privada. Requer transação externa.
set -euo pipefail
cd "$(dirname "$0")"
for arquivo in escala cadastros financeiro agenda auditoria autoatendimento vinculo primeiro-cliente profissionais historico-feedback feedback vagas-publicas contatos privacidade descarte ../whatsapp/banco ../whatsapp/vinculo ../whatsapp/avisos; do
 printf '\n-- %s\n' "$arquivo"
 sed -E '/^(begin|commit);[[:space:]]*$/Id' "$arquivo.sql"
done
cat <<'SQL'

-- O acesso público depende da aprovação do catálogo e dos horários da loja.
revoke execute on function public.wv_vagas_publicas(text,jsonb) from public,anon;
do $$
declare tab regclass;
begin
 for tab in select oid::regclass from pg_class where relnamespace='wv_interno'::regnamespace and relkind='r'
 loop
  execute format('alter table %s enable row level security',tab);
  execute format('revoke all on table %s from public,anon,authenticated',tab);
 end loop;
 if exists(select from pg_proc where pronamespace='public'::regnamespace and left(proname,3)='wv_'
    and has_function_privilege('anon',oid,'execute'))
 then raise exception 'Há uma função pública da WV acessível sem login'; end if;
 if exists(select from wv_interno.limites_avisos where mensal>0) or exists(select from wv_interno.numeros_equipe)
 then raise exception 'Envios e vínculos devem iniciar desligados'; end if;
end $$;
SQL
echo 'do $$ begin'
sed -n '/^with esperado/,/^)/p' conferir-piloto.sql |sed '1s/^/if exists(/; $c) select from esperado where to_regprocedure(assinatura) is null) then'
echo "raise exception 'Faltam funções do piloto'; end if; end \$\$;"
echo "notify pgrst,'reload schema';"
